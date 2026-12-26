use gtest::{
    constants::{DEFAULT_USER_ALICE as A, DEFAULT_USER_BOB as B},
    Program, System,
};
#[test]
fn delayed() {
    let s = System::new();
    let (p, _t) = bound(&s);
    p.send_bytes(A, keyed(20, [0, 5, 1, 4, 0, 1, 255, 3, 255, 255]));
    let first = s.run_next_block();
    println!("create {:?}", first);
    assert!(first.failed.is_empty());
    for cmd in [vec![1, 0], vec![9, 0, 1, 0, 0, 0]] {
        let m = p.send_bytes(B, cmd);
        assert!(s.run_next_block().failed.contains(&m))
    }
    p.send_bytes(A, [1, 0]);
    assert!(s.run_next_block().failed.is_empty());
    for _ in 0..6 {
        assert!(s.run_next_block().log().is_empty())
    }
    p.send_bytes(A, [2, 0]);
    let mut phases = vec![];
    for _ in 0..16 {
        let r = s.run_next_block();
        assert!(r.failed.is_empty(), "{r:?}");
        for l in r.log() {
            let b = l.payload();
            if b.starts_with(b"CH") {
                phases.push(b[4]);
                println!(
                    "block {} phase {} block gas {:?}",
                    s.block_height(),
                    b[4],
                    r.gas_allowance_spent
                )
            }
        }
    }
    assert_eq!(phases, [0, 2, 0, 2, 3])
}
#[test]
fn recipes() {
    let s = System::new();
    let (p, _t) = bound(&s);
    for (id, line) in include_str!("recipes.txt").lines().enumerate() {
        let bytes = line
            .split_whitespace()
            .map(|x| x.parse::<u8>().unwrap())
            .collect::<Vec<_>>();
        p.send_bytes(A, keyed(id as u8, bytes));
        let mut last = None;
        let mut gas = 0u64;
        for _ in 0..80 {
            let r = s.run_next_block();
            assert!(r.failed.is_empty(), "{r:?}");
            gas += r.gas_allowance_spent;
            for l in r.log() {
                let b = l.payload();
                if b.starts_with(b"CH") {
                    assert_eq!(b[3], id as u8);
                    last = Some(b[4])
                }
            }
            if matches!(last, Some(3..=7)) {
                break;
            }
        }
        println!("recipe {id} final {last:?} total block gas {gas}");
        assert_eq!(last, Some([3, 3, 3, 3, 3, 4, 5, 3][id]))
    }
}
fn keyed(id: u8, plan: impl AsRef<[u8]>) -> Vec<u8> {
    [vec![8], vec![id; 16], plan.as_ref().to_vec()].concat()
}
fn phases(s: &System, n: u32) -> Vec<u8> {
    let mut out = vec![];
    for _ in 0..n {
        let r = s.run_next_block();
        assert!(r.failed.is_empty(), "{r:?}");
        out.extend(
            r.log()
                .iter()
                .filter(|l| l.payload().starts_with(b"CH"))
                .map(|l| l.payload()[4]),
        );
    }
    out
}
#[test]
fn cancel_stale() {
    let s = System::new();
    let p = bound(&s).0;
    p.send_bytes(A, keyed(20, [0, 4, 4, 4, 3, 255, 255]));
    assert_eq!(phases(&s, 1), [0]);
    p.send_bytes(A, [3, 0]);
    assert_eq!(phases(&s, 20), [6]);
    let m = p.send_bytes(A, [2, 0]);
    assert!(s.run_next_block().failed.contains(&m));
}
#[test]
fn gas_recovery() {
    let s = System::new();
    let p = bound(&s).0;
    p.send_bytes_with_gas(A, keyed(20, [0, 2, 1, 1, 3, 255, 255]), 20_000_000_000, 0);
    assert_eq!(phases(&s, 5), [7]);
    p.send_bytes(A, [2, 0]);
    assert_eq!(phases(&s, 6), [0, 2, 3]);
}
#[test]
fn superseded_generation() {
    let s = System::new();
    let p = bound(&s).0;
    p.send_bytes(A, keyed(20, [0, 4, 2, 2, 3, 255, 255]));
    assert_eq!(phases(&s, 1), [0]);
    p.send_bytes(A, [4, 0, 7]);
    assert_eq!(phases(&s, 7), [0]);
    assert_eq!(phases(&s, 10), [2, 0, 2, 3]);
}
#[test]
fn access_and_dedup() {
    let s = System::new();
    let p = bound(&s).0;
    let plan = vec![0, 8, 1, 1, 3, 255, 255];
    let cmd = [vec![8; 17], plan.clone()].concat();
    for (user, b) in [(A, plan), (B, cmd.clone()), (A, vec![8]), (A, vec![9, 0])] {
        let m = p.send_bytes(user, b);
        assert!(s.run_next_block().failed.contains(&m))
    }
    p.send_bytes(A, cmd.clone());
    assert_eq!(phases(&s, 1), [0]);
    let m = p.send_bytes(A, cmd);
    assert!(s.run_next_block().failed.contains(&m));
    for op in 1..=7 {
        let m = p.send_bytes(B, if op == 4 { vec![4, 0, 2] } else { vec![op, 0] });
        let r = s.run_next_block();
        assert!(r.failed.contains(&m));
        if op == 7 {
            assert_eq!(
                r.log()
                    .iter()
                    .filter(|l| l.payload().starts_with(b"CH"))
                    .map(|l| l.payload()[4])
                    .collect::<Vec<_>>(),
                [2, 3]
            )
        }
    }
    assert!(phases(&s, 12).is_empty());
}
#[test]
fn budget_halts_recurrence() {
    let s = System::new();
    let p = bound(&s).0;
    p.send_bytes(A, keyed(20, [0, 2, 8, 2, 0, 255, 255]));
    assert_eq!(phases(&s, 24), [0, 2, 0, 2, 4]);
}
#[test]
fn owner_quota() {
    let s = System::new();
    let p = bound(&s).0;
    for i in 0..16 {
        p.send_bytes_with_gas(A, keyed(i, [0, 1, 1, 1, 0, 255, 255]), 20_000_000_000, 0);
        assert_eq!(phases(&s, 1), [7]);
    }
    let m = p.send_bytes(A, keyed(20, [0, 1, 1, 1, 0, 255, 255]));
    assert!(s.run_next_block().failed.contains(&m));
    p.send_bytes(A, [3, 0]);
    assert_eq!(phases(&s, 1), [6]);
    p.send_bytes(A, keyed(20, [0, 1, 1, 1, 0, 255, 255]));
    assert_eq!(phases(&s, 4), [0, 2, 3]);
}
fn bound(s: &System) -> (Program<'_>, Program<'_>) {
    let t = Program::from_file(s, "target/wasm32v1-none/release/probe.wasm");
    let p = Program::from_file(s, "target/wasm32v1-none/release/chronos.wasm");
    t.send_bytes(A, p.id().into_bytes());
    assert!(s.run_next_block().failed.is_empty());
    p.send_bytes(A, [t.id().into_bytes().to_vec(), vec![1]].concat());
    assert!(s.run_next_block().failed.is_empty());
    let bind = [vec![253], p.id().into_bytes().to_vec()].concat();
    let m = t.send_bytes(B, bind.clone());
    assert!(s.run_next_block().failed.contains(&m));
    t.send_bytes_with_gas(A, bind, 12_000_000_000, 0);
    assert!(s.run_next_block().failed.is_empty());
    (p, t)
}
fn template(id: usize) -> Vec<u8> {
    let plan = include_str!("practical.txt")
        .lines()
        .nth(id)
        .unwrap()
        .split_whitespace()
        .map(|s| s.parse::<u8>().unwrap())
        .collect::<Vec<_>>();
    [vec![8], vec![id as u8; 16], plan].concat()
}
fn read(s: &System, t: &Program, id: u8) -> Vec<u8> {
    t.send_bytes(A, [252, id]);
    let r = s.run_next_block();
    assert!(r.failed.is_empty());
    r.log()
        .iter()
        .find(|l| l.payload().starts_with(&[82, 1]))
        .unwrap()
        .payload()
        .to_vec()
}
#[test]
fn domain_effects() {
    let s = System::new();
    let (p, t) = bound(&s);
    for id in [0, 1, 3, 4, 5, 6] {
        p.send_bytes(A, template(id));
        assert_eq!(phases(&s, 6), [0, 2, 0]);
        let before = read(&s, &t, id as u8);
        let trace = phases(&s, 18);
        assert_eq!(trace.last(), Some(&3));
        let after = read(&s, &t, id as u8);
        match id {
            0 => assert_eq!((before[2], after[2]), (1, 0)),
            1 => assert_eq!((before[3], after[3]), (0, 1)),
            3 => {
                assert_eq!(trace, [2, 0, 2, 0, 2, 3]);
                assert_ne!(before[24..28], after[24..28])
            }
            4 => assert_eq!((before[7], after[7]), (0, 1)),
            5 => {
                assert_eq!(before[2], 0);
                assert_ne!(after[8..12], [0; 4])
            }
            6 => {
                assert_eq!(trace, [2, 0, 2, 3]);
                assert_ne!(before[28..32], [0; 4]);
                assert_eq!(after[28..32], [0; 4]);
                assert_ne!(after[24..28], [0; 4])
            }
            _ => unreachable!(),
        }
        println!("slot {id} effects verified {trace:?}")
    }
}
#[test]
fn ballot_majority_and_replay() {
    let s = System::new();
    let (p, t) = bound(&s);
    p.send_bytes(A, template(2));
    assert_eq!(phases(&s, 6), [0, 2, 0]);
    t.send_bytes(B, [251, 2, 1]);
    assert!(s.run_next_block().failed.is_empty());
    let m = t.send_bytes(B, [251, 2, 1]);
    assert!(s.run_next_block().failed.contains(&m));
    assert_eq!(phases(&s, 10), [2, 0, 2, 3]);
    let b = read(&s, &t, 2);
    assert_eq!(b[4..7], [2, 1, 1]);
    assert_ne!(b[24..28], [0; 4]);
    let m = t.send_bytes(A, [251, 2, 0]);
    assert!(s.run_next_block().failed.contains(&m))
}
#[test]
fn ballot_no_quorum() {
    let s = System::new();
    let (p, t) = bound(&s);
    p.send_bytes(A, template(2));
    assert_eq!(phases(&s, 20), [0, 2, 0, 2, 3]);
    let b = read(&s, &t, 2);
    assert_eq!(b[4..7], [3, 0, 0]);
    assert_eq!(b[24..28], [0; 4])
}
#[test]
fn authorization_and_limits() {
    let s = System::new();
    let (p, t) = bound(&s);
    for op in 6..=17 {
        let m = t.send_bytes(A, [op, 1, 3]);
        assert!(s.run_next_block().failed.contains(&m))
    }
    let mut invalid = template(1);
    invalid[18] = 32;
    let m = p.send_bytes(A, invalid);
    assert!(s.run_next_block().failed.contains(&m));
    let m = t.send_bytes(A, [vec![253], p.id().into_bytes().to_vec()].concat());
    assert!(s.run_next_block().failed.contains(&m))
}
#[test]
fn circuit_breaker() {
    let s = System::new();
    let (p, _) = bound(&s);
    let cmd = keyed(1, [0, 8, 1, 1, 3, 255, 255]);
    p.send_bytes(A, cmd);
    assert_eq!(phases(&s, 1), [0]);
    let m = p.send_bytes(B, [240, 1]);
    assert!(s.run_next_block().failed.contains(&m));
    p.send_bytes(A, [240, 1]);
    assert!(phases(&s, 1).is_empty());
    for cmd in [
        vec![2, 0],
        vec![4, 0, 1],
        keyed(2, [0, 1, 1, 1, 0, 255, 255]),
        vec![240, 2],
    ] {
        let m = p.send_bytes(A, cmd);
        assert!(s.run_next_block().failed.contains(&m));
    }
    p.send_bytes(A, [7, 0]);
    assert_eq!(phases(&s, 4), [1]);
    p.send_bytes(A, [240, 0]);
    assert!(phases(&s, 10).is_empty());
    p.send_bytes(A, [2, 0]);
    assert_eq!(phases(&s, 11), [0, 2, 3]);
}
#[test]
fn reconcile_no_redispatch() {
    let s = System::new();
    let (p, t) = bound(&s);
    p.send_bytes(A, keyed(1, [0, 1, 1, 2, 5, 255, 1, 0, 255, 255]));
    assert_eq!(phases(&s, 5), [0, 2, 5]);
    for (user, b) in [(A, [2, 0]), (A, [3, 0]), (B, [11, 0])] {
        let m = p.send_bytes(user, b);
        assert!(s.run_next_block().failed.contains(&m));
    }
    let m = t.send_bytes(A, [248, 0]);
    assert!(s.run_next_block().failed.contains(&m));
    p.send_bytes(A, [11, 0]);
    assert_eq!(phases(&s, 5), [1]);
    let m = p.send_bytes(A, [11, 0]);
    assert!(s.run_next_block().failed.contains(&m));
    p.send_bytes(A, [2, 0]);
    assert_eq!(phases(&s, 6), [0, 2, 3]);
}
#[test]
fn reject_wrong_pair() {
    let s = System::new();
    let t = Program::from_file(&s, "target/wasm32v1-none/release/probe.wasm");
    let p = Program::from_file(&s, "target/wasm32v1-none/release/chronos.wasm");
    t.send_bytes(A, p.id().into_bytes());
    assert!(s.run_next_block().failed.is_empty());
    p.send_bytes(B, [t.id().into_bytes().to_vec(), vec![1]].concat());
    assert!(s.run_next_block().failed.is_empty());
    let m = t.send_bytes(A, [253; 33]);
    assert!(s.run_next_block().failed.contains(&m));
    t.send_bytes(A, [vec![253], p.id().into_bytes().to_vec()].concat());
    assert!(!s.run_next_block().failed.is_empty());
    t.send_bytes(A, [249]);
    assert!(s.run_next_block().log().iter().any(|l| l.payload() == [0]));
    let m = p.send_bytes(B, template(1));
    assert!(s.run_next_block().failed.contains(&m));
}
#[test]
fn malformed_init() {
    for (name, payload) in [
        ("probe", vec![]),
        ("probe", vec![0; 32]),
        ("chronos", vec![1; 32]),
        ("chronos", vec![0; 33]),
        ("chronos", vec![1; 34]),
    ] {
        let s = System::new();
        let p = Program::from_file(&s, format!("target/wasm32v1-none/release/{name}.wasm"));
        let m = p.send_bytes(A, payload);
        assert!(s.run_next_block().failed.contains(&m));
    }
}
#[test]
fn concurrent_capacity_and_tombstones() {
    let s = System::new();
    let (p, t) = bound(&s);
    for id in 0..128u8 {
        p.send_bytes_with_gas(A, keyed(id, [0, 1, 1, 1, 3, 255, 255]), 42_000_000_000, 0);
        if id % 8 == 7 {
            let trace = phases(&s, 6);
            for phase in [0, 2, 3] {
                assert_eq!(trace.iter().filter(|x| **x == phase).count(), 8);
            }
        }
    }
    for id in [0, 128] {
        let m = p.send_bytes(A, keyed(id, [0, 1, 1, 1, 0, 255, 255]));
        assert!(s.run_next_block().failed.contains(&m));
    }
    p.send_bytes(A, [241, 0]);
    assert!(s
        .run_next_block()
        .log()
        .iter()
        .any(|l| l.payload() == [241, 0, 1, 16, 0]));
    for b in [vec![3], vec![3, 255, 1, 0, 1, 0, 0, 0]] {
        let m = t.send_bytes(A, b);
        assert!(s.run_next_block().failed.contains(&m));
    }
}
#[test]
fn finite_refill() {
    let s = System::new();
    let (p, _) = bound(&s);
    p.send_bytes_with_gas(
        A,
        keyed(2, [0, 2, 6, 12, 0, 1, 255, 3, 255, 255]),
        300_000_000_000,
        0,
    );
    let trace = phases(&s, 30);
    assert_eq!(trace.iter().filter(|x| **x == 2).count(), 10);
    assert_eq!(trace.last(), Some(&7));
    p.send_bytes(A, [2, 0]);
    assert_eq!(phases(&s, 8), [0, 2, 0, 2, 3]);
}
#[test]
fn gate_before_binding_and_duplicate_after_completion() {
    let s = System::new();
    let t = Program::from_file(&s, "target/wasm32v1-none/release/probe.wasm");
    let p = Program::from_file(&s, "target/wasm32v1-none/release/chronos.wasm");
    t.send_bytes(A, p.id().into_bytes());
    assert!(s.run_next_block().failed.is_empty());
    p.send_bytes(A, [t.id().into_bytes().to_vec(), vec![1]].concat());
    assert!(s.run_next_block().failed.is_empty());
    let cmd = keyed(0, [0, 1, 1, 1, 3, 255, 255]);
    for b in [cmd.clone(), vec![250; 33], vec![8; 48]] {
        let m = p.send_bytes(A, b);
        assert!(s.run_next_block().failed.contains(&m));
    }
    t.send_bytes_with_gas(
        A,
        [vec![253], p.id().into_bytes().to_vec()].concat(),
        12_000_000_000,
        0,
    );
    assert!(s.run_next_block().failed.is_empty());
    t.send_bytes(A, [249]);
    assert!(s.run_next_block().log().iter().any(|l| l.payload() == [1]));
    p.send_bytes(A, cmd.clone());
    assert_eq!(phases(&s, 4), [0, 2, 3]);
    let m = p.send_bytes(A, cmd);
    assert!(s.run_next_block().failed.contains(&m));
}
#[test]
fn halt_covers_full_active_book() {
    let s = System::new();
    let (p, _) = bound(&s);
    for id in 0..16 {
        p.send_bytes_with_gas(A, keyed(id, [0, 32, 1, 1, 3, 255, 255]), 42_000_000_000, 0);
        assert_eq!(phases(&s, 1), [0]);
    }
    p.send_bytes(A, [240, 1]);
    assert!(phases(&s, 35).is_empty());
    for id in 0..16 {
        p.send_bytes(A, [7, id]);
        assert_eq!(phases(&s, 1), [1]);
    }
    p.send_bytes(A, [3, 0]);
    assert_eq!(phases(&s, 1), [6]);
    p.send_bytes(A, [241, 0]);
    assert!(s
        .run_next_block()
        .log()
        .iter()
        .any(|l| l.payload() == [241, 1, 1, 1, 112]));
}
