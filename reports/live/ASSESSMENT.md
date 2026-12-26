# CHRONOS · Vara Mainnet assessment, 26 December 2026

**Hold. A 7 VARA total wallet balance is insufficient.** This assessment covers two fresh restricted-mode program creations, a one-time binding and a five-block Single pulse on Vara L1. It does not authorize execution. The production showcase and its recorded history remain unchanged.

## Read-only observations

[Official Gear API](https://wiki.vara.network/docs/vara-network/api) endpoint wss://rpc.vara.network returned Vara Network, Live, spec vara 20201, SS58 137, VARA with 12 decimals, 57 peers, not syncing. Genesis 0xfe1b4c55fd4d668101126434206571a7838a8b6b93a6d1b95d607e78e6c53763 matched [Talisman](https://github.com/TalismanSociety/chaindata/blob/main/dist/chains/byId/vara.json) and [SubWallet](https://github.com/Koniverse/SubWallet-ChainList/blob/master/packages/chain-list/src/data/ChainInfo.json). Finalized heights 38,837,082 and 38,837,087 were linked to their canonical hashes and fresh timestamps through the same RPC. See [Mainnet observations](mainnet.json). This trusts the endpoint, without independent consensus verification. The historical testnet remains unavailable. No Mainnet wallet was connected, queried for funds or used for signing.

The public release registry is 37,056 bytes and the scheduler 63,808 bytes. Both matched reports/wasm.sha256 in the public repository and passed import and export checks. Both code IDs were absent on Mainnet at the check. Mainnet dry runs of both upload initializations succeeded. The original repository artifacts also passed their own checksums. Their sizes are 37,072 and 63,856 bytes. Build path remapping means these pairs have different IDs. Do not mix approvals or actor predictions across them.

## Funding envelope in VARA

Price observed was 100 base units per gas, or 0.1 VARA per billion gas. Block gas limit 750 billion. Fee estimates use unsigned calls and Polkadot.js queryInfo with dummy account and encoded-size placeholder, nonce zero, zero tip and keepAlive. No signing key or submission method is used. The operator's actual nonce and fees may differ. No value transfers are included.

| Operation | Inclusion estimate | Gas basis | Chosen gas cap | Cap value | Program deposit |
|---|---:|---:|---:|---:|---:|
| Registry upload and init | 1.9587907453 | Mainnet minimum 535,596,377 | 1,071,192,754 | 0.1071192754 | 1 |
| Scheduler upload and restricted init | 2.0400480626 | Mainnet minimum 430,461,524 | 860,923,048 | 0.0860923048 | 1 |
| Bind once | 0.1423634410 | Local 801,661,589 | 2,000,000,000 | 0.2 | 0 |
| Keyed Single pulse | 0.1423627696 | Local gTest sweep | 60,000,000,000 | 6 | 0 |

Initialization is part of each upload. The scheduler receives the registry ID and byte 01. Binding sends fd and the scheduler ID to the registry. Fee quotes for the last two calls measure the extrinsic shape. No real deployed Mainnet destination exists for handle simulation. The chosen limits are planning assumptions. Never use the dummy IDs, salts or request keys for commissioning.

[Program creation](https://wiki.vara.network/docs/developing/build/deploy) locks one existential deposit per program. The observed minimum is 1 VARA. Plan for two locked deposits plus 1 VARA retained by the sender. No separate per-byte storage bond was identified for this path. Code size affects inclusion cost. The public pair totals 100,864 bytes before instrumentation. Persistent state, gas schedules and runtime upgrades require further testing.

- The two uploads alone, using only their simulated minimum gas plus three balances, require 7.095444598 VARA.
- Four inclusion fees total 4.2835650185 VARA. Adding deposits and sender minimum gives 7.2835650185 even before gas.
- Gross planning amount at the selected caps is 13.6767765987. Adding 20% of inclusion fees plus gas caps, excluding fixed balances, yields **15.81213191844 VARA**. Shortfall against 7 is 8.81213191844. Rounded planning amount 16 VARA.
- The existing 300 billion workflow default instead gives **44.61213191844 VARA** buffered. These are funding envelopes, not predicted permanent debits. Actual gas refunds may reduce net spending. Waiting for projected initialization and binding refunds would reduce the unbuffered 60 billion scenario to about 13.46. No retry, redeployment, extra control or independent audit costs are included.

[Reservation accounting](https://wiki.vara.network/docs/developing/build/gstd/gas-reservation) is inside the workflow limit. The contract reserves remaining gas less 18 billion, hence at most 42 billion (4.2 VARA) at the 60 billion cap, or 282 billion (28.2 VARA) at 300 billion. The actual amount depends on gas spent first. The requested lifetime is delay plus five blocks, with the reservation immediately used for a delayed dispatch. Both reservation and dispatch hold rates read 100 gas/block and reserve threshold 1. For scale, ten blocks at that rate are 1,000 gas (0.0000001 VARA), five blocks are 500 gas (0.00000005 VARA), before threshold accounting. These examples are not line items to add to the cap. Target gas, reply deposits and scheduler processing also consume the same envelope.

## Local evidence and safety gates

[Earlier isolated node history](development.json) was read back after the switch to read-only assessment. Prior local development transactions at blocks 27, 31 and 35 initialized both original builds and returned 0x01 on binding. Checked extrinsic hashes, recipients, queue IDs, reply correlation, frozen balances and finality. No subsequent submission. The scheduler's automatic gas estimator trapped on a forbidden function. Fixed-limit calculateReply simulations succeeded at 45, 60 and 300 billion on the development runtime 20200. An auto reply does not prove execution. No finalized workflow transaction is claimed.

[Public build gTest](pulse-gtest.json) starts with fresh programs in memory, binds once, creates a keyed workflow at lab block 4 and observes dispatch and completion at 9. At 38 billion the job was Unfunded, at 40 billion it queued then became Unfunded. At 41–45, 50, 60, 75, 100 and 300 billion it reached Done with 7,435,280,624 local gas spent across the session after setup. Never substitute that spent amount for the required funded limit. Six engine and twelve compiled tests passed. No public transaction, wallet signature or asset movement was used for the assessment.

Hold pending independent review, a reliable scheduler gas estimator and full finalized lifecycle rehearsal under an approved environment. Check code and immutable target binding, initializer identity, one-time admin choice, duplicate keys, lifetime quotas, missed wakes, stale or late replies, gas exhaustion and non-idempotent target effects. The test registry has public counter operations and unweighted ballots. No asset custody, emergency global stop or migration procedure. An uncertain effect must be reconciled before replacement.

[RustSec scan](rustsec.json) found 64 package/advisory matches across 44 distinct advisories including Wasmtime. None of the five flagged package versions appeared in the normal/build dependency tree for the wasm32v1-none programs. This does not clear the native harness or node binary. Restrict the lab to trusted inputs and remediate or review advisories before release. npm audit including development dependencies reported zero known vulnerabilities.

## Reproduction

From a repository matching the desired compiled artifacts run node scripts/preflight.mjs. Use node scripts/mainnet-assess.mjs PUBLIC_BUILD_ROOT for read-only estimates on the public build, where the directory contains both the manifest and compiled files. It transmits the selected program bytes to the RPC for simulation. Select only reviewed public bytes. Run node --experimental-strip-types scripts/pulse-rehearsal.mjs PUBLIC_BUILD_ROOT with the matching lab executable. The earlier isolated node readback requires that session's target/live/run.json and historical state. Run node scripts/assessment-budget.mjs to reproduce [the arithmetic](budget.json) from the saved observations without any network.
