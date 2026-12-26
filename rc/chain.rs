mod chain {
    use super::*;
    use gstd::{exec, msg, ActorId, MessageId, ReservationId};
    struct Entry {
        owner: ActorId,
        key: [u8; 16],
        ticks: u8,
        query: Option<MessageId>,
        job: Job,
        request: Option<MessageId>,
        last: [u8; 2],
    }
    struct Book {
        target: ActorId,
        creator: ActorId,
        halted: bool,
        paired: bool,
        guardians: [ActorId; 3],
        votes: [Option<(ActorId, u32)>; 3],
        recovery: Option<(ActorId, u32)>,
        predecessor: Option<ActorId>,
        successor: Option<ActorId>,
        entries: Vec<Entry>,
    }
    static mut BOOK: Option<Book> = None;
    fn book() -> &'static mut Book {
        unsafe { (*core::ptr::addr_of_mut!(BOOK)).as_mut().unwrap() }
    }
    const G: u64 = 1_000_000_000;
    #[no_mangle]
    extern "C" fn init() {
        assert_eq!(msg::size(), 161);
        let init = msg::load_bytes().unwrap();
        assert!(init[32] == 1 && msg::source() != exec::program_id());
        let target = ActorId::from(<[u8; 32]>::try_from(&init[..32]).unwrap());
        assert!(
            target != msg::source()
                && !target.is_zero()
                && target != exec::program_id()
                && msg::value() == 0
        );
        let guardians: [ActorId; 3] =
            core::array::from_fn(|i| actor(&init[33 + 32 * i..65 + 32 * i]));
        for (i, id) in guardians.iter().enumerate() {
            assert!(
                !id.is_zero()
                    && *id != target
                    && *id != exec::program_id()
                    && *id != msg::source()
                    && !guardians[..i].contains(id)
            );
        }
        let prior = actor(&init[129..]);
        assert!(
            prior.is_zero()
                || (prior != exec::program_id()
                    && prior != target
                    && prior != msg::source()
                    && !guardians.contains(&prior))
        );
        unsafe {
            BOOK = Some(Book {
                target,
                creator: msg::source(),
                halted: false,
                paired: false,
                guardians,
                votes: [None; 3],
                recovery: None,
                predecessor: (!prior.is_zero()).then_some(prior),
                successor: None,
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
    fn active(s: &Book) -> usize {
        s.entries
            .iter()
            .filter(|e| !matches!(e.job.phase, Done | Failed | Cancelled))
            .count()
    }
    const TICK: u64 = 26 * G;
    fn schedule(id: u8, e: &mut Entry, refill: bool) {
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
            // Reserve only the remaining bounded window, never the caller's surplus.
            if refill {
                let per_run: u8 = j
                    .graph
                    .iter()
                    .map(|n| if matches!(n[0], 2 | 17) { 3 } else { 1 })
                    .sum();
                e.ticks = j.left.min(10).min(per_run.saturating_mul(j.runs));
            }
            let gas = TICK * u64::from(e.ticks);
            if e.ticks == 0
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
    fn actor(bytes: &[u8]) -> ActorId {
        ActorId::from(<[u8; 32]>::try_from(bytes).unwrap())
    }
    const DELAY: u32 = 600;
    const EXPIRY: u32 = 3600;
    fn freeze(s: &mut Book) {
        s.halted = true;
        for e in &mut s.entries {
            if e.job.phase == Queued {
                e.job.phase = Paused
            }
        }
    }
    // A second distinct guardian freezes dispatch. Only the nominated account can accept.
    fn govern(s: &mut Book, src: ActorId, b: &[u8], now: u32) -> bool {
        if let Some((_, at)) = s.recovery {
            if now.saturating_sub(at) > EXPIRY {
                s.recovery = None;
                s.votes = [None; 3];
            }
        }
        match b {
            [230, bytes @ ..] => {
                assert!(
                    s.paired
                        && s.predecessor.is_none()
                        && s.successor.is_none()
                        && s.recovery.is_none()
                );
                let i = s.guardians.iter().position(|g| *g == src).unwrap();
                let candidate = actor(bytes);
                assert!(
                    !candidate.is_zero()
                        && !s.guardians.contains(&candidate)
                        && candidate != s.creator
                        && candidate != s.target
                        && candidate != exec::program_id()
                );
                s.votes[i] = Some((candidate, now));
                if s.votes
                    .iter()
                    .flatten()
                    .filter(|(key, at)| *key == candidate && now.saturating_sub(*at) <= EXPIRY)
                    .count()
                    >= 2
                {
                    freeze(s);
                    s.recovery = Some((candidate, now));
                    s.votes = [None; 3];
                }
            }
            [231, 0] => {
                let (candidate, at) = s.recovery.unwrap();
                assert!(src == candidate && now.saturating_sub(at) >= DELAY);
                s.creator = src;
                for e in &mut s.entries {
                    e.owner = src
                }
                s.recovery = None;
            }
            // Retire first. A delivery failure can only be retried to the same successor.
            [232, bytes @ ..] => {
                assert!(
                    src == s.creator
                        && s.paired
                        && s.predecessor.is_none()
                        && s.recovery.is_none()
                        && s.halted
                        && active(s) == 0
                );
                let next = actor(bytes);
                assert!(
                    !next.is_zero()
                        && next != src
                        && next != exec::program_id()
                        && next != s.target
                        && !s.guardians.contains(&next)
                );
                assert!(s.successor.is_none_or(|id| id == next));
                s.successor = Some(next);
                let mut data = vec![233];
                data.extend(src.into_bytes());
                msg::send_bytes_with_gas(next, data, 5 * G, 0).unwrap();
            }
            [233, admin @ ..] => {
                assert!(s.predecessor == Some(src) && s.paired && actor(admin) == s.creator);
                s.predecessor = None;
            }
            [234, 0] => {
                let mut status = vec![234, s.halted as u8, s.paired as u8];
                status.extend(s.creator.into_bytes());
                status.extend(s.predecessor.unwrap_or_default().into_bytes());
                status.extend(s.successor.unwrap_or_default().into_bytes());
                let (candidate, at) = s.recovery.unwrap_or_default();
                status.extend(candidate.into_bytes());
                status.extend(at.to_le_bytes());
                msg::reply_bytes(status, 0).unwrap();
                return true;
            }
            _ => return false,
        }
        msg::reply_bytes([1], 0).unwrap();
        true
    }
    #[no_mangle]
    extern "C" fn handle() {
        assert_eq!(msg::value(), 0);
        assert!((2..=79).contains(&msg::size()));
        let b = msg::load_bytes().unwrap();
        let src = msg::source();
        let s = book();
        let now = exec::block_height();
        if b[0] == 250 {
            assert!(src == s.target && b[1..] == s.creator.into_bytes());
            s.paired = true;
            msg::reply_bytes([1], 0).unwrap();
            return;
        }
        if govern(s, src, &b, now) {
            return;
        }
        if !matches!(b[0], 7 | 9 | 241) {
            assert!(s.predecessor.is_none() && s.successor.is_none() && s.recovery.is_none());
        }
        if b[0] != 9 {
            assert_eq!(src, s.creator);
        }
        if let [240, flag @ 0..=1] = b.as_slice() {
            s.halted = *flag == 1;
            for e in &mut s.entries {
                if s.halted && e.job.phase == Queued {
                    e.job.phase = Paused;
                }
            }
            msg::reply_bytes([240, *flag], 0).unwrap();
            return;
        }
        if b == [241, 0] {
            msg::reply_bytes(
                [
                    241,
                    s.halted as u8,
                    s.paired as u8,
                    16 - active(s) as u8,
                    128 - s.entries.len() as u8,
                ],
                0,
            )
            .unwrap();
            return;
        }
        if b[0] == 8 {
            assert!(
                s.paired && !s.halted && b.len() >= 56 && actor(&b[1..33]) == exec::program_id()
            );
            let key = <[u8; 16]>::try_from(&b[33..49]).unwrap();
            assert!(s.entries.len() < 128 && active(s) < 16);
            assert!(!s.entries.iter().any(|e| e.key == key), "duplicate create");
            let job = Job::parse(&b[49..]).unwrap();
            // Slots are permanently assigned to a single workflow lineage in this generation.
            if let Some(slot) = job.slot {
                assert!(!s.entries.iter().any(|e| e.job.slot == Some(slot)));
            }
            assert!(!job.graph.iter().any(|n| matches!(n[0], 3 | 4)));
            let id = s.entries.len() as u8;
            s.entries.push(Entry {
                owner: src,
                key,
                ticks: 0,
                query: None,
                job,
                request: None,
                last: [255; 2],
            });
            schedule(id, &mut s.entries[id as usize], true);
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
            if s.halted || j.phase != Queued || b[2..] != j.epoch.to_le_bytes() || now < j.due {
                return;
            }
            e.ticks = e.ticks.checked_sub(1).unwrap();
            let op = j.graph[j.step as usize][0];
            e.last = [op, 255];
            let mut payload = vec![op, j.slot.unwrap_or(255), j.delay, id];
            payload.extend(j.epoch.to_le_bytes());
            let m = msg::send_bytes_with_gas(s.target, payload, 5 * G, 0).unwrap();
            exec::reply_deposit(m, 10 * G + TICK * u64::from(e.ticks)).unwrap();
            e.request = Some(m);
            j.phase = Pending;
            j.left -= 1;
            j.due = now.saturating_add(32);
            publish(id, e);
            return;
        }
        assert_eq!(src, e.owner);
        if b[0] == 7 {
            publish(id, e);
            return;
        }
        if b[0] == 11 {
            assert!(j.phase == Unknown && e.request.is_some());
            let m = msg::send_bytes_with_gas(s.target, [248, id], 5 * G, 0).unwrap();
            exec::reply_deposit(m, 10 * G).unwrap();
            e.query = Some(m);
            return;
        }
        assert!(!s.halted || !matches!(b[0], 2 | 4));
        j.control(b[0], *b.get(2).unwrap_or(&0), now);
        schedule(id, e, true)
    }
    #[no_mangle]
    extern "C" fn handle_reply() {
        let s = book();
        if msg::source() != s.target {
            return;
        }
        let m = msg::reply_to().unwrap();
        if let Some((id, e)) = s.entries.iter_mut().enumerate().find(|(_, e)| {
            (e.request == Some(m) && e.job.phase == Pending)
                || (e.query == Some(m) && e.job.phase == Unknown)
        }) {
            let reconcile = e.query == Some(m);
            let ok = msg::reply_code().unwrap().is_success();
            let answer = if reconcile {
                e.query = None;
                if !ok || msg::size() != 33 {
                    return;
                }
                let b = msg::load_bytes().unwrap();
                if b[0] > 2 || b[1..] != e.request.unwrap().into_bytes() {
                    return;
                }
                e.job.phase = Pending;
                vec![b[0]]
            } else if ok && msg::size() == 1 {
                msg::load_bytes().unwrap()
            } else {
                vec![]
            };
            e.last[1] = answer.first().copied().unwrap_or(254);
            e.job.settle(&answer);
            if e.job.phase != Unknown {
                e.request = None;
            }
            if (s.halted || reconcile) && e.job.phase == Queued {
                e.job.phase = Paused;
            }
            schedule(id as u8, e, false)
        }
    }
}
