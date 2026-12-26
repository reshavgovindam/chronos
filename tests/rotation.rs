// The ignored suites require the separate RC binary built by scripts/rc.sh.
use gstd::ActorId;
use gtest::{
    constants::{
        DEFAULT_USER_ALICE as A, DEFAULT_USER_BOB as B, DEFAULT_USER_CHARLIE as C,
        DEFAULT_USER_EVE as E,
    },
    Program, System,
};
const NEW: u64 = 76543;
fn address(n: u64) -> [u8; 32] {
    ActorId::from(n).into_bytes()
}
fn pair(s: &System, previous: [u8; 32]) -> Program<'_> {
    let registry = Program::from_file(s, "target/wasm32v1-none/release/probe.wasm");
    let p = Program::from_file(s, "target/rc/rotation.wasm");
    registry.send_bytes(A, p.id().into_bytes());
    ok(s);
    let mut init = registry.id().into_bytes().to_vec();
    init.push(1);
    for user in [B, C, E] {
        init.extend(address(user))
    }
    init.extend(previous);
    p.send_bytes(A, init);
    ok(s);
    registry.send_bytes(A, [vec![253], p.id().into_bytes().to_vec()].concat());
    ok(s);
    p
}
fn ok(s: &System) {
    let r = s.run_next_block();
    assert!(r.failed.is_empty(), "{r:?}");
}
fn reject(s: &System, p: &Program, user: u64, data: impl AsRef<[u8]>) {
    let m = p.send_bytes(user, data.as_ref().to_vec());
    assert!(s.run_next_block().failed.contains(&m));
}
fn cmd(p: &Program, key: u8, slot: u8) -> Vec<u8> {
    [
        vec![8],
        p.id().into_bytes().to_vec(),
        vec![key; 16],
        vec![10, slot, 0, 12, 1, 1, 14, 255, 255],
    ]
    .concat()
}
fn propose() -> Vec<u8> {
    [vec![230], address(NEW).to_vec()].concat()
}
#[test]
#[ignore]
fn quorum_delay_acceptance_and_loss_of_old_authority() {
    let s = System::new();
    s.mint_to(NEW, 1_000_000_000_000_000);
    let p = pair(&s, [0; 32]);
    reject(&s, &p, A, propose());
    for _ in 0..2 {
        p.send_bytes(B, propose());
        ok(&s)
    }
    p.send_bytes(A, cmd(&p, 1, 0));
    ok(&s);
    p.send_bytes(C, propose());
    ok(&s);
    reject(&s, &p, A, [240, 0]);
    reject(&s, &p, A, [3, 0]);
    reject(&s, &p, NEW, [231, 0]);
    for _ in 0..600 {
        ok(&s)
    }
    reject(&s, &p, B, [231, 0]);
    p.send_bytes(NEW, [231, 0]);
    ok(&s);
    reject(&s, &p, A, [240, 0]);
    reject(&s, &p, NEW, [231, 0]);
    reject(&s, &p, NEW, [2, 0]);
    p.send_bytes(NEW, [240, 0]);
    ok(&s);
    p.send_bytes(NEW, [2, 0]);
    ok(&s);
    for _ in 0..12 {
        ok(&s)
    }
    p.send_bytes(NEW, [7, 0]);
    assert!(s
        .run_next_block()
        .log()
        .iter()
        .any(|m| m.payload().starts_with(&[67, 72, 2, 0, 3])));
}
#[test]
#[ignore]
fn migration_requires_drain_and_blocks_payload_replay() {
    let s = System::new();
    let p = pair(&s, [0; 32]);
    let next = pair(&s, p.id().into_bytes());
    let retire = [vec![232], next.id().into_bytes().to_vec()].concat();
    reject(&s, &next, A, cmd(&next, 1, 0));
    reject(&s, &next, A, [vec![233], address(A).to_vec()].concat());
    let first = cmd(&p, 1, 0);
    p.send_bytes(A, first.clone());
    ok(&s);
    p.send_bytes(A, [240, 1]);
    ok(&s);
    reject(&s, &p, A, retire.clone());
    p.send_bytes(A, [3, 0]);
    ok(&s);
    reject(&s, &p, B, retire.clone());
    p.send_bytes(A, retire);
    ok(&s);
    reject(&s, &p, A, [240, 0]);
    reject(&s, &p, A, cmd(&p, 2, 1));
    reject(&s, &next, A, first);
    next.send_bytes(A, cmd(&next, 2, 1));
    ok(&s);
    reject(&s, &next, A, cmd(&next, 2, 2));
    reject(&s, &next, A, cmd(&next, 3, 1));
    for _ in 0..14 {
        ok(&s)
    }
    reject(&s, &next, A, cmd(&next, 4, 1));
}
#[test]
#[ignore]
fn expired_recovery_and_uncertain_effects_fail_closed() {
    let s = System::new();
    s.mint_to(NEW, 1_000_000_000_000_000);
    let p = pair(&s, [0; 32]);
    let mut bad = cmd(&p, 3, 3);
    let n = bad.len();
    bad[n - 3] = 5;
    p.send_bytes(A, bad);
    ok(&s);
    for _ in 0..14 {
        ok(&s)
    }
    for user in [B, E] {
        p.send_bytes(user, propose());
        ok(&s)
    }
    for _ in 0..3601 {
        ok(&s)
    }
    reject(&s, &p, NEW, [231, 0]);
    reject(&s, &p, A, [vec![232], address(77777).to_vec()].concat());
    p.send_bytes(A, [11, 0]);
    ok(&s);
}
