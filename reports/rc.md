# Local verification · 2026-12-26

The public snapshot was exercised from a separate workspace on Ubuntu 24.04 amd64 using Node 22.24.0, npm 10.9.9, Rust 1.100.1, wasm32v1-none and native PostgreSQL 16.16. Local dependency caches were available. Remote GitHub Actions status is separate.

| Check | Result |
|---|---|
| Clean installation | npm ci --ignore-scripts from the lockfile using the offline cache |
| Rust | 6 engine tests and 12 compiled gTest cases passed |
| Artifacts | Wasm imports, exports and SHA-256 digests checked after Cargo path remapping |
| SDK and wallet | 13 Vitest tests passed with simulated extension and RPC transport |
| Unsigned preparation | Offline stage, gas margin and genesis rejection checks passed |
| Database | Isolated native restore, rollback, continuity, API filtering and role checks passed |
| Next.js | Both production and recorded showcase builds passed |
| Browser | 12 local tests plus 2 showcase tests at 1440 and 390 pixels passed |

The five receipts in app/recording.json came from an isolated execution of Membership expiry with a 5-block interval, 300 billion lab gas and 12 advanced blocks. The two dispatches occurred at lab heights 9 and 14. The screenshots named example-* show that session. The original gallery shows the local workspace, including its disconnected network views.

The wallet and RPC tests are simulations. No live network deployment, consensus verification, signed operation, independent security audit or production readiness claim is included.
