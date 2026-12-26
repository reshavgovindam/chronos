# CHRONOS commissioning · 26 December 2026

**Isolated local lifecycle passed. Mainnet remains on hold.** This report supersedes the outstanding signed rehearsal gate in the [earlier assessment](../hardening/README.md). It covers the unchanged [candidate Wasm pair](../wasm.sha256). No Mainnet transaction, real account, production release or public deployment was used.

## Chain and evidence

The verified Gear 2.2.1 binary started with temporary storage, reserved-only peering, loopback RPC and archive history. The signer was the public development Alice fixture on this disposable chain. No real credential was loaded. Every signature was preceded by a check of the fixed loopback profile, Development name and type, pinned genesis, zero peers, sync status, vara-testnet runtime 20200, canonical finalized header, fresh runtime lookup at that hash and block-one instance anchor. Subsequent calls checked the previous transaction's canonical block too.

- Genesis `0xd6409f9c999de2fee1f4c8787fecab2533d8ff20fe7649614ed80415b9cc7129`
- Block-one anchor `0x3bc18108e6135f19e703f1ea6d255aa6f6e8653ed2f7e2dd77931fa0c9d3baf9`
- Registry `0xdb89c2a061adf8e092147d29fc67720cc55fdf9cb0475d649bd9233a0c499d96`
- Scheduler `0x0bba733e14804c53f76a46710605093f0601fccb0426a2b935a64d8b5f929b20`
- Final verification block 202, `0x9aaff26415999b90e44aee817e83a172298a4d5b281c0dd1f7eeefe02ba625ea`

[Finalized evidence](finalized.json) contains 19 signed local transactions, including one intentional duplicate rejection, 33 scheduler receipts and historical reads. Verification matched queued IDs, signer, extrinsic hashes, payloads, sources, recipients and reply correlation against canonical blocks and checked header continuity. The registry reads used calculateReply at specific finalized hashes. This trusts the single local node. The evidence is an RPC capture without independent consensus or storage proofs. The temporary chain was stopped after the final balance check.

| Check | Observed finalized behavior |
|---|---|
| Commissioning | Registry 126, scheduler 130, challenge 133. The initial pending acknowledgment was followed by a confirmed registry binding at 133. Both actor code IDs matched. |
| Pulse | Queued 137, due 142, Pending and Done at 142. This operation has no persistent target effect. |
| Interrupted recurrence | Slot 3 checkpoints at 144 and 147. Halt 148 blocked the wake due 150. Manual resume 188 led to exactly one remaining checkpoint at 191. |
| Emergency stop | Job 2 queued 144. Snapshot 152 confirmed Paused. Unhalt 156. Manual resume 160 invalidated the earlier wake. Slot 4 changed only at 184. |
| Cancellation | Job 3 queued 164, cancelled 168, due 176. Slot 5 remained zero through 202. |
| Uncertain outcome | Malformed no-effect fixture returned Unknown at 173. Journal query settled Done at 176 with one Pending dispatch. Actual network loss was not induced. |
| Replay | Repeating the original keyed request at 179 returned UserspacePanic with duplicate create. No additional job or target effect appeared. |
| Continuous recurrence | Slot 6 changed at 194, 196 and 198, then stopped. |
| Underfunding | Deliberate 20 billion gas request at 196 yielded Unfunded. Refill at 200 completed with one slot 7 checkpoint at 202. |

The two commissioning invocations used the same local journal. The initial halt also suspended recurrence, so the continuation explicitly resumed it and exercised a separate uninterrupted job. [Balances](balances.json) show a net decrease of 15.5432890402 development tokens across the entire exercise through block 225. Each program held one frozen test token and the owner had no remaining reservation. This figure covers all test cases and has no real monetary cost.

## Indexer and regressions

[Native PostgreSQL 16.16](index.txt) ran on a temporary Unix socket. The actual indexer stopped at 148 with 9 receipts. A second process checked the stored cursor and backfilled to 202 with 33. A third process restarted at 202 with the same 33. All rows, hashes, raw payloads and decoded fields matched the archive extraction. This tested orderly process restarts. Separate tests exercised rollback, disconnect, gap and parent rejection, database dump and restore and limited roles. No existing database was used.

[Tests](tests.txt) passed for 8 engine cases, 20 compiled Wasm tests, 16 SDK and route tests, 12 Chromium cases, release fixtures, TypeScript and a fresh candidate build. Responsive tests covered desktop and mobile widths. The showcase stayed unchanged.

The refreshed RustSec scan used database bc59f0e1a3b483937cc168f612e1fee83e0216ec and still returned 64 matches over 44 IDs. The [native dependency review](../hardening/RustSec.md) and [dependency trees](../hardening/dependency-paths.txt) remain applicable. Targeted Cargo update dry runs for the affected packages, gTest, sandbox host, cache, interfaces and tracing selected zero compatible updates. No lockfile or engine substitution was made. Sixteen native dispositions and two unsoundness warnings remain open. Keep native tooling isolated. npm audit reported zero vulnerabilities.

## Revised Mainnet envelope

[Read-only fee observations](mainnet.json) at finalized heights 38,837,687–38,837,692 used Vara runtime 20201 and dummy size-equivalent upload payloads. Both candidate code IDs were absent. No candidate binary was sent to Mainnet. The local scheduler estimator worked on the deployed handler. Mainnet could differ from local runtime 20200.

| Stage | Local estimated minimum gas | Tested limit | Mainnet inclusion proxy in VARA |
|---|---:|---:|---:|
| Registry and init | 556,118,481 | 2,000,000,000 | 1.9837930959 |
| Scheduler and init | 439,094,995 | 2,000,000,000 | 2.0494239329 |
| Reciprocal binding | 9,023,654,740 | 15,000,000,000 | 0.1423634410 |
| One pulse | 33,420,703,271 | 42,000,000,000 | 0.1423627696 |

[Budget](budget.json) uses the tested limits, including the larger constructor and binding allowances compared with the earlier estimate. Fees 4.3179432394 plus gas caps 6.1 plus three minimum balances give 13.4179432394 VARA. The 26 billion delayed reservation is included within the pulse cap. Adding 20% of fees and gas gives **15.50153188728 VARA**, a shortfall of **8.50153188728** against seven. This conservative envelope excludes extra jobs and retries and assumes no refunds. Requote exact calls and verify runtime compatibility before deployment. See [Vara deployment guidance](https://wiki.vara.network/docs/developing/build/deploy).

## Verification and blockers

Run these offline from the repository root with installed dependencies.

```sh
node --experimental-strip-types scripts/commission-check.mjs
node scripts/hardening-budget.mjs --commission
sha256sum -c reports/commission/SHA256SUMS
```

The offline checker validates internal consistency. Live archive revalidation requires the original temporary node. A new rehearsal requires a separate working directory with a fresh journal, pinned binary, verified artifacts and authorized local development signing. Never clear a pending journal to retry an uncertain submission. Block timing can change, so inspect job states if a halt interrupts a different step.

Outstanding gates include independent audit, native dependency risk resolution or isolation review, single-admin and migration planning, Mainnet-specific commissioning quotes, sufficient funds and separate explicit authorization. The test registry remains unsuitable for asset custody or binding voting.
