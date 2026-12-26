// Deterministically replay a bounded local session. No RPC, wallet or file input.
use gtest::{constants::DEFAULT_USER_ALICE as A, ProgramBuilder, System};
fn main() {
    let s = System::new();
    let t = ProgramBuilder::from_binary(
        include_bytes!("../target/wasm32v1-none/release/probe.wasm").as_slice(),
    )
    .build(&s);
    let p = ProgramBuilder::from_binary(
        include_bytes!("../target/wasm32v1-none/release/chronos.wasm").as_slice(),
    )
    .build(&s);
    t.send_bytes(A, p.id().into_bytes());
    assert!(s.run_next_block().failed.is_empty());
    p.send_bytes(A, [t.id().into_bytes().to_vec(), vec![1]].concat());
    assert!(s.run_next_block().failed.is_empty());
    t.send_bytes(A, [vec![253], p.id().into_bytes().to_vec()].concat());
    assert!(s.run_next_block().failed.is_empty());
    let mut gas = 0u64;
    let mut blocks = 0;
    for line in std::env::args().skip(1).take(64) {
        let mut parts = line.split(':');
        let n = parts.next().unwrap().parse::<u32>().unwrap();
        if let Some(raw) = parts.next() {
            let bytes: Vec<u8> = raw
                .as_bytes()
                .chunks_exact(2)
                .map(|x| u8::from_str_radix(std::str::from_utf8(x).unwrap(), 16).unwrap())
                .collect();
            let dest = if matches!(bytes[0], 251 | 252) {
                &t
            } else {
                &p
            };
            let mid = dest.send_bytes_with_gas(A, bytes, n as u64 * 1_000_000_000, 0);
            println!("input {mid:?}");
        }
        let steps = if line.contains(':') { 1 } else { n };
        blocks += steps;
        assert!(blocks <= 2048);
        for _ in 0..steps {
            let r = s.run_next_block();
            gas += r.gas_allowance_spent;
            for m in &r.failed {
                println!("failed {} {m:?}", s.block_height())
            }
            for (i, l) in r.log().iter().enumerate() {
                let b = l.payload();
                if l.source() == p.id() && matches!(b, [240, 0..=1]) {
                    println!("halt {}", b[1]);
                }
                if (l.source() == p.id() && b.starts_with(b"CH"))
                    || (l.source() == t.id() && b.starts_with(&[82, 1]))
                {
                    print!("event {} {} {:?} ", s.block_height(), i, l.id());
                    for byte in b {
                        print!("{byte:02x}")
                    }
                    println!();
                }
            }
        }
    }
    println!("end {} {}", s.block_height(), gas)
}
