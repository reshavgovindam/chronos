#![no_std]
#[cfg(target_arch = "wasm32")]
mod probe {
    use gstd::{exec, msg, prelude::*, ActorId, MessageId};
    #[derive(Default)]
    struct Record {
        member_until: u32,
        cooldown: u32,
        ballot_until: u32,
        voters: Vec<ActorId>,
        yes: u8,
        decision: u8,
        locked_until: u32,
        released: bool,
        checkpoint: u32,
        maintenance: u32,
    }
    impl Record {
        fn inspect(&self, now: u32) -> Vec<u8> {
            let mut b = vec![
                82,
                1,
                (now < self.member_until) as u8,
                (now >= self.cooldown) as u8,
                self.decision,
                self.yes,
                self.voters.len() as u8,
                self.released as u8,
            ];
            for field in [
                self.member_until,
                self.cooldown,
                self.ballot_until,
                self.locked_until,
                self.checkpoint,
                self.maintenance,
            ] {
                b.extend(field.to_le_bytes())
            }
            b
        }
        fn apply(&mut self, op: u8, delay: u8, now: u32) -> u8 {
            let deadline = now.checked_add(delay as u32).unwrap();
            match op {
                6 => self.member_until = deadline,
                7 if self.member_until != 0 && now >= self.member_until => self.member_until = 0,
                8 if self.cooldown <= now => self.cooldown = deadline,
                9 if self.cooldown != 0 && now >= self.cooldown => self.cooldown = 0,
                10 if self.ballot_until == 0 => {
                    self.ballot_until = deadline;
                    self.decision = 1
                }
                11 if self.decision == 1 && now >= self.ballot_until => {
                    let passed = 2 * self.yes as usize > self.voters.len();
                    self.decision = if passed { 2 } else { 3 };
                    return passed as u8;
                }
                12 if self.locked_until == 0 => self.locked_until = deadline,
                13 if self.locked_until != 0 && !self.released && now >= self.locked_until => {
                    self.released = true
                }
                14 => self.checkpoint = now,
                15 => return (now < self.member_until) as u8,
                16 if self.maintenance == 0 => self.maintenance = deadline.checked_add(2).unwrap(),
                17 if self.maintenance > now => return 2,
                17 if self.maintenance != 0 => {
                    self.maintenance = 0;
                    self.checkpoint = now
                }
                _ => return 0,
            }
            1
        }
    }
    struct Registry {
        admin: ActorId,
        expected: ActorId,
        challenge: Option<MessageId>,
        bound: bool,
        journal: Vec<Option<(u32, MessageId, u8)>>,
        records: Vec<Record>,
        count: u32,
    }
    static mut STORE: Option<Registry> = None;
    #[no_mangle]
    extern "C" fn init() {
        assert_eq!(msg::value(), 0);
        assert_eq!(msg::size(), 32);
        let expected = ActorId::from(<[u8; 32]>::try_from(msg::load_bytes().unwrap()).unwrap());
        assert!(!expected.is_zero() && expected != msg::source() && expected != exec::program_id());
        unsafe {
            STORE = Some(Registry {
                admin: msg::source(),
                expected,
                challenge: None,
                bound: false,
                journal: vec![None; 128],
                records: (0..32).map(|_| Record::default()).collect(),
                count: 0,
            })
        }
    }
    #[no_mangle]
    extern "C" fn handle() {
        assert!(msg::size() <= 33 && msg::value() == 0);
        let state = unsafe { (*core::ptr::addr_of_mut!(STORE)).as_mut().unwrap() };
        let src = msg::source();
        let now = exec::block_height();
        let answer = match msg::load_bytes().unwrap().as_slice() {
            [253, id @ ..] => {
                assert!(src == state.admin && !state.bound && id == state.expected.into_bytes());
                let challenge = [vec![250], state.admin.into_bytes().to_vec()].concat();
                let m =
                    msg::send_bytes_with_gas(state.expected, challenge, 4_000_000_000, 0).unwrap();
                exec::reply_deposit(m, 4_000_000_000).unwrap();
                state.challenge = Some(m);
                2 // pending. Confirm via 249.
            }
            [249] => state.bound as u8,
            [248, id] => {
                assert!(state.bound && src == state.expected);
                let (_, m, result) = state.journal[*id as usize].unwrap();
                msg::reply_bytes([vec![result], m.into_bytes().to_vec()].concat(), 0).unwrap();
                return;
            }
            [252, slot] => {
                msg::reply_bytes(state.records[*slot as usize].inspect(now), 0).unwrap();
                return;
            }
            [251, slot, vote @ 0..=1] => {
                let r = &mut state.records[*slot as usize];
                assert!(
                    r.decision == 1
                        && now < r.ballot_until
                        && r.voters.len() < 32
                        && !r.voters.contains(&src)
                );
                r.voters.push(src);
                r.yes += *vote;
                1
            }
            [op @ 0..=17, slot, delay, id, tail @ ..] => {
                assert!(state.bound && src == state.expected && *delay > 0);
                let epoch = u32::from_le_bytes(tail.try_into().unwrap());
                let last = &mut state.journal[*id as usize];
                assert!(epoch > last.map_or(0, |x| x.0));
                let result = match op {
                    0 => 1,
                    1 | 5 => 0,
                    2 => 2,
                    3 => {
                        state.count = state.count.checked_add(1).unwrap();
                        1
                    }
                    4 => (state.count % 2 == 0) as u8,
                    _ => state.records[*slot as usize].apply(*op, *delay, now),
                };
                *last = Some((epoch, msg::id(), result));
                // Fault fixture 5 has a known no-effect outcome and malformed wire reply.
                if *op == 5 {
                    99
                } else {
                    result
                }
            }
            _ => panic!("invalid command"),
        };
        msg::reply_bytes([answer], 0).unwrap();
    }
    #[no_mangle]
    extern "C" fn handle_reply() {
        let state = unsafe { (*core::ptr::addr_of_mut!(STORE)).as_mut().unwrap() };
        if msg::source() == state.expected && state.challenge == Some(msg::reply_to().unwrap()) {
            state.challenge = None;
            state.bound = msg::reply_code().unwrap().is_success()
                && msg::size() == 1
                && msg::load_bytes().unwrap() == [1];
        }
    }
}
