# CHRONOS pre-Mainnet review · 26 December 2026

**Hold Mainnet.** This internal review covers the candidate contracts in src/lib.rs and demo/src/lib.rs, the commissioning scripts, SDK and trusted native lab. No independent review or signed lifecycle is complete. This directory supersedes historical deployment instructions and quotes for these artifacts only. No changes to public deployment or historical receipts.

## What was verified

- [Build and identity](checks.txt). Independent clean compilation from the second candidate checkout matched both SHA-256 digests. The release Wasm modules import no gr_gas_available. Earlier automatic estimation trapped on a forbidden function. Both calls that made allocations depend on remaining gas were removed. Preflight rejects that import. This isolates a likely cause without proving the exact earlier trap site.
- [Gear RPC](estimator.json). Official Gear 2.2.1 development binary, ephemeral loopback, zero peers, vara-testnet 20200, finalized heads 18 and 21. Both production constructors were simulated with dummy IDs. A separate test adapter replaces only scheduler init, sets an empty paired book and calls handle with the input. Local automatic gas simulation returned 33,399,339,064 for a pulse and 111,399,339,064 for four ticks. The adapter bypasses pairing and includes init overhead. It exercises initial reservation and enqueue only. Its returned reserved field is zero after dispatch. The adapter is excluded from release artifacts.
- [gTest](wasm-tests.txt) and [gas sweep](pulse.json). At 20 billion the pulse reports Unfunded. All tested limits from 34 through 300 billion reached Done. At 42 billion it queued in lab block 4 and dispatched and completed in block 9. Measured session cost after setup was 7,474,486,122 gas. Recovery, recurring calls, cancellation, stale wakes, mismatched admins, quota, eight concurrent jobs per batch through 128 IDs, 16 simultaneous pauses, replay and malformed outcomes were exercised locally. The standalone invariant loop covers 32 budgets × 8 run counts × 5 reply values. SDK and route tests, type checking and mocked unsigned release preparation passed.
- **No workflow finalized on a blockchain in this run.** Local node finality is independent of simulations. Signed submissions were prohibited. A future approved isolated-node run must check actual handle estimation, upload identities and code IDs, reciprocal binding, delayed dispatch, recurring runs, cancellation, exhaustion/refill, lost replies, node restart, finalized event backfill and duplicate suppression. Preserve canonical block hashes, extrinsic and message IDs, correlated replies, effects and balance deltas for each step. Reject early, duplicate, orphaned or missing effects. Existing historical node transactions concern different builds.

## Protocol and audit scope

All payloads below use hexadecimal bytes. All calls require zero value. Obtain fresh salts and independently verify code hashes, predicted IDs and initializer identity for both programs. A program address alone cannot authenticate an initializer. Reject an occupied prediction or unexpected uploader and recompute both IDs. Never reuse an earlier approval.

1. Registry init accepts the predicted 32-byte scheduler. Scheduler init accepts the registry ID followed by 01. Empty, open and unkeyed modes are retired. Both programs must have the same administrator. Registry fd plus the pinned scheduler starts the challenge. Its initial reply 02 means pending. Scheduler checks registry source and admin. Registry commits only on matching successful challenge reply. Read f9 at a finalized head and require 01 before scheduling. A lost challenge reply requires admin retry while unbound. Scheduler paired alone is insufficient. Preparation checks the finalized registry reply before a pulse.
2. The administrator creates with 08, a permanent 16-byte request key and a validated plan. Slots are shared by design. Never use overlapping mutating plans on the same record without reviewing interleavings. Sixteen active jobs include unresolved, paused and underfunded jobs. Completion, cancellation and terminal failure free active capacity. Lifetime limit is 128. IDs and keys never recycle. f100 returns f1, halt flag, pairing flag, free active slots and free lifetime IDs.
3. The initial funded window is at most ten 26-billion-gas ticks, bounded by remaining attempts and runs times graph cost. Busy-capable nodes count as three. A valid wake consumes one tick, sends 5 billion gas to the target and deposits 10 billion plus remaining ticks for its reply. Receipt and wake reply deposits are 3 billion each on their originating calls. All amounts fit within the caller envelope under tested conditions. Delay plus five blocks covers the reservation, consumed immediately for delayed send. Arbitrary surplus no longer goes to reservations. Window exhaustion yields Unfunded. Owner resume 02 plus ID funds the next window. Re-estimate after any runtime pricing change.
4. f001 stops new dispatch and pauses queued jobs. Already dispatched effects can complete. No automatic resumption on f000. Obtain snapshots with 07 plus ID after a halt because no bulk receipts are emitted. Reconcile before individual resumes. Stale wake epochs cannot run replacement work. A missed wake can be recovered with 06 after due plus 32 blocks. Pause cannot recall a transaction or refund an already allocated wake.
5. Pending expires via 05 at its deadline. Unknown blocks cancellation and automatic retry. Use 0b plus ID to query the registry. Source, query reply ID, successful status, exact length and original dispatch ID must match. The journal retains the last committed outcome per job with a monotonic epoch. Recovery settles once and pauses any continuation. Retry the read if it is lost. Absent or mismatched evidence leaves the job frozen. The malformed fixture deliberately returns 99 decimal for a recorded no-effect condition. It models a damaged reply, not an actual target timeout. No forced success or blind resend is supported.
6. Offline CLI examples include npm run cli -- halt, unhalt, capacity, bound and reconcile 0. Each prints a payload only. The registry receives bound. The scheduler receives the other commands.

## Mainnet funding model

[Read-only observations](mainnet.json) from wss://rpc.vara.network matched the pinned Vara genesis and runtime 20201. The endpoint reported 57 peers and fresh finalized heights 38,837,375 and 38,837,379. This trusts one RPC. Both candidate code IDs were absent. Unsigned paymentInfo used a dummy account, nonce zero, zero tip, keepAlive and same-length zero-filled upload data to avoid sending private candidate binaries. Initialization caps use twice the local minima. Binding and pulse caps were exercised in gTest. Public-chain dry runs with these exact bytes remain unverified.

| Operation | Fee proxy in VARA | Gas cap | Cap value in VARA |
|---|---:|---:|---:|
| Registry including init | 1.9837930959 | 1,112,236,962 | 0.1112236962 |
| Scheduler including init | 2.0494239329 | 878,189,990 | 0.0878189990 |
| Bind and challenge | 0.1423634410 | 12,000,000,000 | 1.2 |
| One five-block pulse | 0.1423627696 | 42,000,000,000 | 4.2 |

[Integer calculation](budget.json) uses 100 base units per gas and 12 decimals. The pulse includes 2.6 VARA for the 26-billion reservation. Both reservation and dispatch hold rates are 100 gas/block with threshold 1. Avoid double counting. Two program deposits plus wallet minimum add 3 VARA. Gross 12.916985934600, plus 20% on fees and gas, gives **14.900383121520 VARA**. Seven falls short by 7.900383121520. This is a conservative funding envelope before refunds. It excludes additional transactions, recovery, recurring workflows, changing fees and potential future storage or rent charges. Requote actual stage inputs before approval. See [Vara deployment](https://wiki.vara.network/docs/developing/build/deploy) and [API](https://wiki.vara.network/docs/vara-network/api).

## Release gates and reviewer priorities

- [RustSec review](RustSec.md) lists all 44 distinct advisories with [dependency evidence](dependency-paths.txt). Sixteen remain open for native execution. Two additional unsoundness warnings remain. No applicable vulnerable package version was found in the release Wasm trees. [npm audit](npm-audit.json) returned zero. Never expose the lab publicly. Bind the HTTP listener to loopback and isolate it from credentials. Origin checks cannot authenticate non-browser clients.
- Review static mutable state and Gear rollback, instrumentation, delayed deposit pricing, stale or out-of-order replies, query races, loss of the binding acknowledgement, exhaustion at maximum state and any overlap between global halt and pending effects. Confirm that target operation and journal persistence are atomic under gas faults. Verify cancellation and manual recovery against finalized target effects.
- The single administrator is a trust and availability risk. No key rotation, data migration or in-place upgrade is provided. Drain or cancel outstanding work, freeze uncertain effects, export verified snapshots and preserve original programs read-only before commissioning a fresh pair. Review any transfer separately. Demo ballots are unweighted and susceptible to multiple accounts. This registry is unsuitable for custody or binding governance.
- Independent audit, remediation, full signed isolated rehearsal, operator approval and fresh funding review remain required. No signatures, transactions, public deployments, pushes or wallet queries were made.

## Reproduce on a trusted Linux x86-64 host

Use Rust 1.100.1 with wasm32v1-none, Node 22.24.0 and Python 3. No database is touched. Run from the package root.

```sh
npm ci --ignore-scripts
bash scripts/contracts.sh
node scripts/preflight.mjs
node --experimental-strip-types tests/release.mjs
npm test
node --experimental-strip-types scripts/pulse-rehearsal.mjs
node scripts/hardening-budget.mjs
cargo audit --json > audit.json
python3 scripts/rustsec-review.py audit.json
```

Cargo audit 0.23.0 reports findings with a nonzero exit. Review database changes before regenerating classifications. The review script fails on changed advisory sets. To repeat local simulations, provide the pinned Gear 2.2.1 binary as target/live/gear, run bash scripts/estimator-fixture.sh then bash scripts/gear-local.sh in a separate terminal. Wait for finality and run node scripts/check-estimator.mjs. Stop the temporary node afterwards. Optional node scripts/hardening-quote.mjs reads public Mainnet and transmits code IDs and dummy fee inputs only. It has no submission path.
