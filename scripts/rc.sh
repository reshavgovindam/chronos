#!/usr/bin/env bash
# Build only the experimental scheduler in a separate path. Preserve both commissioned binaries.
set -euo pipefail
sha256sum -c reports/wasm.sha256
mkdir -p target/rc
cat >target/rc/Cargo.toml <<'MANIFEST'
[package]
name="rotation"
version="0.3.0-rc.1"
edition="2021"
license="GPL-3.0-only"
[lib]
path="lib.rs"
crate-type=["cdylib"]
[dependencies]
gstd="=2.2.1"
[workspace]
MANIFEST
cp Cargo.lock target/rc/
sed '/^#\[cfg(target_arch = "wasm32")\]/,$d' src/lib.rs >target/rc/lib.rs
cat rc/chain.rs >>target/rc/lib.rs
export CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$PWD=/chronos"
cargo rustc --offline --manifest-path target/rc/Cargo.toml --target-dir target --target wasm32v1-none --release -- -C link-arg=--import-memory -C link-arg=--allow-undefined
mv target/wasm32v1-none/release/rotation.wasm target/rc/rotation.wasm
cargo test --locked --offline --test rotation -- --ignored
sha256sum -c reports/wasm.sha256
