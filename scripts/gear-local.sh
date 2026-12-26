#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
binary=target/live/gear
echo "332ccdb8195ad1ead524ba7e0a6bf61e7b119c543bd07eb366efb3c2b95b6790  $binary" | sha256sum -c -
exec "$binary" --dev --tmp --reserved-only --no-mdns --no-telemetry --no-prometheus \
  --listen-addr /ip4/127.0.0.1/tcp/0 --rpc-port "${LOCAL_GEAR_PORT:-19944}" --rpc-methods safe \
  --rpc-cors http://127.0.0.1:3150 --state-pruning archive --blocks-pruning archive \
  --no-hardware-benchmarks
