#![no_std]
#[cfg(target_arch = "wasm32")]
mod probe {
    use gstd::{exec, msg, prelude::*, ActorId};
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
        scheduler: Option<ActorId>,
        records: Vec<Record>,
        count: u32,
    }
    static mut STORE: Option<Registry> = None;
    #[no_mangle]
    extern "C" fn init() {
        assert_eq!(msg::value(), 0);
        unsafe {
            STORE = Some(Registry {
                admin: msg::source(),
                scheduler: None,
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
            [0] => 1,
            [1] => 0,
            [2] => 2,
            [3] => {
                state.count = state.count.saturating_add(1);
                1
            }
            [4] => (state.count % 2 == 0) as u8,
            [253, id @ ..] => {
                assert!(src == state.admin && state.scheduler.is_none());
                let actor = ActorId::from(<[u8; 32]>::try_from(id).unwrap());
                assert!(!actor.is_zero() && actor != exec::program_id());
                state.scheduler = Some(actor);
                1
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
            [op @ 6..=17, slot, delay] => {
                assert!(state.scheduler == Some(src) && *delay > 0);
                state.records[*slot as usize].apply(*op, *delay, now)
            }
            _ => 99,
        };
        msg::reply_bytes([answer], 0).unwrap();
    }
}
