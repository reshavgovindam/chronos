# Operator guide

## From template to execution

Open [Templates](http://localhost:3000/#templates) and select Membership expiry. The inspector edits the selected operation, destinations, record, block interval, cycles and dispatch cap. Append connects the previous last true edge. Drag T or F to a later node, or double-click an edge to end the path. Delete rewrites indices and ends references to the deleted step. Drag nodes to reposition them. Auto layout clears stored positions. The last 40 editing changes are undoable while Studio is mounted. Import accepts a raw Plan or a Studio JSON export up to 64 KiB. Export includes positions and source template. Keep a copy before switching templates.

Rehearsal predicts paths from an empty registry without other voters, gas, transport errors or delivery latency. Studio flags unreachable nodes. Rehearsal is distinct from Wasm execution.

On Scheduler choose 300 billion gas for this example and click Schedule locally. With the default five-block delay, advance five blocks. Read record 0 to see active membership. That query consumes a block. Advance five more blocks and read again. The grant has expired. Switch to the local timeline to inspect the Queued → Pending → Queued → Pending → Done sequence. Each replay reconstructs the session from the browser command log, so it advances only on input. Reload restores the log. Reset discards it. The 64-command, 2,048-block cap applies to a single log. A deployment starts with 16 active jobs and 128 lifetime IDs. Replaying across different contract builds may change results.

Local gas is gTest input per command. A funding window reserves 26 billion gas per bounded tick, at most ten ticks. A low limit may produce Unfunded or trap before a receipt. Try 20 billion, then resume with 300 billion. Displayed gas includes all local blocks after initialization. It is neither a live fee nor a quote. Dispatch cap counts attempts across the plan, including busy retries.

## Stateful records

The target in demo/src/lib.rs maintains 32 numeric application slots. An external application associates a slot with a resource and decides how to enforce it. There is no NFT transfer, token escrow, account login or game server here. Reads are public. Use separate slots to avoid competing jobs. One interval controls both step scheduling and the intrinsic duration written by a grant, cooldown, seal or ballot. A later reschedule changes future waits without rewriting existing target deadlines.

| CLI ID | Workflow | Verifiable effect |
|---|---|---|
| 8 | Membership expiry | Grant until target height plus interval. Active reads stop at expiry even if cleanup is delayed. |
| 9 | Gaming cooldown | Ability becomes unavailable until its deadline. The restore action clears the timer. |
| 10 | Governance ballot | Open a single ballot. Vote during the interval. A strict majority of cast votes passes and writes a checkpoint. Empty or tied ballots reject. |
| 11 | Recurring checkpoints | Four independent calls write the latest execution height. |
| 12 | Permit time lock | Seal a nonfinancial permit once. Release can only succeed at or after the stored height. |
| 13 | Conditional access | Check active membership. The true branch checkpoints, the false branch grants membership. |
| 14 | Service recovery | Set maintenance until interval plus two blocks. Recovery returns no-effect Busy until ready, then clears maintenance and checkpoints. |

The registry accepts one vote per actor and at most 32 voters per ballot. The local browser represents one gTest actor. Governance and permits are single-use per slot. A false result can terminate a successful workflow. Always inspect the target result. The original eight diagnostics retain IDs 0–7 and use a separate shared counter. The catalog displays one-based figure numbers.

## Integration and verification

Use the existing pinned Node runtime. scripts/integrate.ts is a complete external HTTP client for local replay. It submits two real registry queries and asserts membership expiry. It does not write the user's browser log. For network integration, construct unsigned bytes in the SDK. The following calls assume an operator-approved plan and an application-persisted, unique 16-byte request ID.

```ts
import { keyedCreate, practical, targetCommand, readRecord, history } from './sdk.ts'
const createCommand = keyedCreate(practical[0].plan, requestId)
const recordQuery = targetCommand(0)
const state = readRecord(await queryRegistry(recordQuery))
if (state.member) await enableMemberView()
const recent = await history(origin, jobId, {phase:'Pending'})
```

The application supplies queryRegistry, enableMemberView, origin, jobId and requestId. Security-sensitive access checks must enforce verified state server-side. The query is a registry handle message, potentially fee-bearing when submitted. Send scheduler creates and lifecycle messages to the scheduler only. Send binding, reads and votes to the target only. Public wallet access is read-only. Only an explicitly configured development client offers scheduler transaction review. Never generate a fresh ID simply because submission timed out.

| Bytes | Destination and behavior |
|---|---|
| 253, scheduler actor ID (32 bytes) | Start a challenge after pairing. Confirm f9 returns 01. |
| 252, slot | Registry replies with record bytes. Decode with readRecord. |
| 251, slot, vote | Registry accepts 0 for no or 1 for yes before the deadline. |
| 8, request ID (16 bytes), 10, slot, legacy plan starting with 0 | Restricted scheduler create. Use keyedCreate. The inner plan alone cannot be submitted. |
| 0–17, slot or 255, interval, job, little-endian epoch | Bound scheduler to registry only, in SDK operations order. |
| CH, 2, legacy receipt fields, slot, interval, last operation, last outcome | Scheduler receipt of 21 bytes. 255 means no operation or pending result, 254 denotes no usable success reply. Other non-boolean/non-busy results require reconciliation. |

Run npm run cli -- list to see zero-based IDs. Use npm run cli -- keyed 8 followed by your persisted 32-character lowercase hex request ID. Use npm run cli -- read 0 or npm run cli -- vote 2 yes for target bytes. encode is for legacy plans. No CLI command signs.

GET /api/events accepts job, phase, q, before and view=jobs. Search is literal and case insensitive over owner, block, message ID, block hash and raw bytes. The page cursor is the last block and ordinal joined by a hyphen. Jobs view selects the latest receipt per job before filtering. Historical rows indexed before provenance support require replay for raw verification. A 503 means no usable projection. The Observatory polls every six seconds when monitoring. It reports the stored cursor and fetch time, without assuming RPC freshness. Archive checks encoded bytes against fields and exports the selected rows. Compare genesis, program, finalized block hash and event ordinal against independent trusted infrastructure before relying on results.

## Emergency controls

Emergency pause stops queued work. Lifting it does not resume individual jobs. Obtain fresh snapshots before manual resume. Unknown permits reconciliation with the registry journal, never cancellation or blind retries. The offline CLI supports halt, unhalt, capacity, bound and reconcile JOB. Use the 16-active and 128-lifetime capacity query before new work. A resource slot must be isolated from overlapping mutations. See reports/hardening/README.md for exact bytes and reports/commission/README.md for the local rehearsal.
