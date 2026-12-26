#![no_std]
use gstd::prelude::*;
#[derive(Clone, Copy, PartialEq, Debug)]
#[repr(u8)]
pub enum Phase {
    Queued,
    Paused,
    Pending,
    Done,
    Failed,
    Unknown,
    Cancelled,
    Unfunded,
}
use Phase::*;
pub struct Job {
    pub slot: Option<u8>,
    pub graph: Vec<[u8; 3]>,
    pub phase: Phase,
    pub step: u8,
    pub runs: u8,
    pub left: u8,
    pub delay: u8,
    pub retries: u8,
    pub due: u32,
    pub epoch: u32,
}
impl Job {
    pub fn parse(b: &[u8]) -> Option<Self> {
        let (slot, b) = match b {
            [10, id @ 0..=31, inner @ ..] => (Some(*id), inner),
            _ => (None, b),
        };
        if !(7..=28).contains(&b.len())
            || (b.len() - 4) % 3 != 0
            || b[0] != 0
            || b[1] == 0
            || !(1..=8).contains(&b[2])
            || !(1..=32).contains(&b[3])
        {
            return None;
        }
        let graph: Vec<[u8; 3]> = b[4..].chunks_exact(3).map(|v| [v[0], v[1], v[2]]).collect();
        for (i, n) in graph.iter().enumerate() {
            if n[0] > if slot.is_some() { 17 } else { 5 }
                || n[1..]
                    .iter()
                    .any(|&j| j != 255 && (j as usize <= i || j as usize >= graph.len()))
            {
                return None;
            }
        }
        Some(Self {
            slot,
            graph,
            phase: Queued,
            step: 0,
            runs: b[2],
            left: b[3],
            delay: b[1],
            retries: 0,
            due: 0,
            epoch: 0,
        })
    }
    pub fn control(&mut self, op: u8, d: u8, now: u32) {
        match (self.phase, op) {
            (Queued, 1) => self.phase = Paused,
            (Paused | Unfunded, 2) => self.phase = Queued,
            (Queued | Paused | Unfunded | Unknown | Failed, 3) => self.phase = Cancelled,
            (Queued | Paused | Unfunded, 4) if d > 0 => {
                self.delay = d;
                self.phase = Queued
            }
            (Pending, 5) if now >= self.due => self.phase = Unknown,
            (Queued, 6) if now > self.due.saturating_add(32) => self.phase = Unfunded,
            _ => panic!("invalid transition"),
        }
    }
    pub fn settle(&mut self, answer: &[u8]) {
        assert_eq!(self.phase, Pending);
        match answer {
            [a @ 0..=1] => {
                let next = self.graph[self.step as usize][if *a == 1 { 1 } else { 2 }];
                self.retries = 0;
                if next == 255 {
                    self.runs -= 1;
                    self.step = 0;
                    if self.runs == 0 {
                        self.phase = Done;
                        return;
                    }
                } else {
                    self.step = next
                }
            }
            [2] if self.retries < 2 => self.retries += 1,
            [2] => {
                self.phase = Failed;
                return;
            }
            _ => {
                self.phase = Unknown;
                return;
            }
        }
        self.phase = if self.left == 0 { Failed } else { Queued };
    }
}
#[cfg(target_arch = "wasm32")]
mod chain {
    use super::*;
    use gstd::{exec, msg, ActorId, MessageId, ReservationId};
    struct Entry {
        owner: ActorId,
        key: Option<[u8; 16]>,
        job: Job,
        request: Option<MessageId>,
        last: [u8; 2],
    }
    struct Book {
        target: ActorId,
        creator: Option<ActorId>,
        entries: Vec<Entry>,
    }
    static mut BOOK: Option<Book> = None;
    fn book() -> &'static mut Book {
        unsafe { (*core::ptr::addr_of_mut!(BOOK)).as_mut().unwrap() }
    }
    const G: u64 = 1_000_000_000;
    #[no_mangle]
    extern "C" fn init() {
        let init = msg::load_bytes().unwrap();
        assert!(init.len() == 32 || (init.len() == 33 && init[32] == 1));
        let target = ActorId::from(<[u8; 32]>::try_from(&init[..32]).unwrap());
        assert!(!target.is_zero() && target != exec::program_id() && msg::value() == 0);
        unsafe {
            BOOK = Some(Book {
                target,
                creator: (init.len() == 33).then(msg::source),
                entries: vec![],
            })
        }
    }
    fn publish(id: u8, e: &Entry) {
        let j = &e.job;
        let mut event = vec![
            67,
            72,
            1,
            id,
            j.phase as u8,
            j.step,
            j.runs,
            j.left,
            j.retries,
        ];
        event.extend(j.due.to_le_bytes());
        event.extend(j.epoch.to_le_bytes());
        if let Some(slot) = j.slot {
            event[2] = 2;
            event.extend([slot, j.delay, e.last[0], e.last[1]])
        }
        let receipt = msg::send_bytes_with_gas(e.owner, event, 0, 0).unwrap();
        exec::reply_deposit(receipt, 3 * G).unwrap();
    }
    fn schedule(id: u8, e: &mut Entry) {
        let j = &mut e.job;
        if j.phase == Queued {
            j.epoch = j.epoch.checked_add(1).unwrap();
            let delay = if j.retries == 0 {
                j.delay as u32
            } else {
                1 << j.retries
            };
            j.due = exec::block_height().checked_add(delay).unwrap();
            let mut data = vec![9, id];
            data.extend(j.epoch.to_le_bytes());
            let gas = exec::gas_available().saturating_sub(18 * G);
            if gas < 20 * G
                || ReservationId::reserve(gas, delay + 5)
                    .and_then(|r| {
                        msg::send_bytes_delayed_from_reservation(
                            r,
                            exec::program_id(),
                            data,
                            0,
                            delay,
                        )
                        .map(|m| exec::reply_deposit(m, 3 * G).unwrap())
                    })
                    .is_err()
            {
                j.phase = Unfunded
            }
        }
        publish(id, e)
    }
    #[no_mangle]
    extern "C" fn handle() {
        assert_eq!(msg::value(), 0);
        assert!((2..=47).contains(&msg::size()));
        let b = msg::load_bytes().unwrap();
        let src = msg::source();
        let s = book();
        let now = exec::block_height();
        if matches!(b[0], 0 | 8) {
            assert!(s.creator.is_none_or(|owner| owner == src && b[0] == 8));
            let (key, plan) = if b[0] == 8 {
                assert!(b.len() >= 24 && matches!(b[17], 0 | 10));
                let k = <[u8; 16]>::try_from(&b[1..17]).unwrap();
                assert!(
                    !s.entries.iter().any(|e| e.owner == src && e.key == Some(k)),
                    "duplicate create"
                );
                (Some(k), &b[17..])
            } else {
                (None, b.as_slice())
            };
            assert!(
                s.entries.len() < 128 && s.entries.iter().filter(|e| e.owner == src).count() < 16
            );
            let job = Job::parse(plan).unwrap();
            assert!(job.slot.is_none() || s.creator == Some(src));
            let id = s.entries.len() as u8;
            s.entries.push(Entry {
                owner: src,
                key,
                job,
                request: None,
                last: [255; 2],
            });
            schedule(id, &mut s.entries[id as usize]);
            return;
        }
        assert_eq!(
            b.len(),
            match b[0] {
                9 => 6,
                4 => 3,
                _ => 2,
            }
        );
        let id = b[1];
        let e = &mut s.entries[id as usize];
        let j = &mut e.job;
        if b[0] == 9 {
            assert_eq!(src, exec::program_id());
            if j.phase != Queued || b[2..] != j.epoch.to_le_bytes() || now < j.due {
                return;
            }
            let gas = exec::gas_available().saturating_sub(15 * G);
            if gas < 6 * G {
                j.phase = Unfunded
            } else {
                let op = j.graph[j.step as usize][0];
                e.last = [op, 255];
                let payload = if op >= 6 {
                    vec![op, j.slot.unwrap(), j.delay]
                } else {
                    vec![op]
                };
                let m = msg::send_bytes_with_gas(s.target, payload, 5 * G, 0).unwrap();
                exec::reply_deposit(m, gas).unwrap();
                e.request = Some(m);
                j.phase = Pending;
                j.left -= 1;
                j.due = now.saturating_add(32);
            }
            publish(id, e);
            return;
        }
        assert_eq!(src, e.owner);
        if b[0] == 7 {
            publish(id, e);
            return;
        }
        j.control(b[0], *b.get(2).unwrap_or(&0), now);
        schedule(id, e)
    }
    #[no_mangle]
    extern "C" fn handle_reply() {
        let s = book();
        if msg::source() != s.target {
            return;
        }
        let m = msg::reply_to().unwrap();
        if let Some((id, e)) = s
            .entries
            .iter_mut()
            .enumerate()
            .find(|(_, e)| e.request == Some(m) && e.job.phase == Pending)
        {
            e.request = None;
            let bytes = if msg::reply_code().unwrap().is_success() && msg::size() == 1 {
                msg::load_bytes().unwrap()
            } else {
                vec![]
            };
            e.last[1] = bytes.first().copied().unwrap_or(254);
            e.job.settle(&bytes);
            schedule(id as u8, e)
        }
    }
}
