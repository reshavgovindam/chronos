#!/usr/bin/env bash
# Build a separate init-to-handle adapter. Never copied to the release directory.
set -euo pipefail
mkdir -p target/live
python3 - <<'PY'
s=open("src/lib.rs").read()
a=s.index('    extern "C" fn init()')
b=s.index('    fn publish',a)
open('target/live/fixture.rs','w').write(s[:a]+'''    extern "C" fn init(){
        unsafe { BOOK=Some(Book{ target: ActorId::from([7u8;32]), creator:msg::source(), halted:false,paired:true,entries:vec![] }); }
        handle();
    }
''' +s[b:])
PY
mkdir -p target/live/adapter
cat >target/live/adapter/Cargo.toml <<'MANIFEST'
[package]
name="adapter"
version="0.0.0"
edition="2021"
[lib]
path="../fixture.rs"
crate-type=["cdylib"]
[dependencies]
gstd="=2.2.1"
[workspace]
MANIFEST
cp Cargo.lock target/live/adapter/
export CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$PWD=/chronos"
cargo rustc --offline --manifest-path target/live/adapter/Cargo.toml --target-dir target --target wasm32v1-none --release -- -C link-arg=--import-memory -C link-arg=--allow-undefined
mv target/wasm32v1-none/release/adapter.wasm target/live/fixture.wasm
