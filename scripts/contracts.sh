set -eu
# Keep local user paths out of public Wasm and stabilize checksums across CI homes.
export CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$PWD=/chronos"
for p in probe chronos; do
cargo rustc --locked --release --target wasm32v1-none -p "$p" --lib -- -C link-arg=--import-memory -C link-arg=--allow-undefined
done
sha256sum -c reports/wasm.sha256
cargo build --locked --example lab
cargo test --locked -- --nocapture
