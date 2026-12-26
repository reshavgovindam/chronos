# CHRONOS external release runbook

[Observed blockers and references](../reports/external.md) · [Showcase](showcase.md) · [Execution evidence](release.md)

## Read-only admission

Use Node 22.24.0 and the existing artifact directory. No signing key is needed. Keep all operator inputs in a private shell outside Git. The health script checks name, genesis, symbol, decimals, prefix, peers, sync, canonical block hashes, recent timestamps and increasing finalized height over 15 seconds. A failed sample calls for investigation. It does not prove permanent outage.

```sh
export RPC=wss://testnet.vara.network
export GENESIS=0x525639f713f397dcf839bd022cd821f367ebcf179de7b9253531f8adbe5436d6
node scripts/testnet-health.mjs
```

Stop on failure. A trusted replacement can be tested with RPC set for that check only. Verify its operator and current genesis independently with Gear. The builder, browser and existing preflight pin the official endpoint. Review any replacement across all three before use. A reset genesis requires a new identity review and separate projection. Never bypass a mismatch.

## One unsigned call at a time

Follow the [Vara upload guide](https://wiki.vara.network/docs/vara-network/api/upload-program) and [extrinsic reference](https://wiki.vara.network/docs/vara-network/api/extrinsics). After admission, export OWNER as the operator's public 32-byte lowercase 0x hex ID. Use the same operator for both initializers. Generate these identifiers once and preserve them privately with the commissioning record. Never regenerate on a timeout.

```sh
export TARGET_SALT=0x$(openssl rand -hex 20)
export PROGRAM_SALT=0x$(openssl rand -hex 20)
export REQUEST_ID=0x$(openssl rand -hex 16)
export TARGET_CODE=0x0017cf95d48243275b359430b30de8b5c3360de5ee4e792a3dd96ab82eb1fc56
export CODE=0xe5ebe8aa0b55fbcde5d44920c51ca8a13470d99620bdb29ad1e669aff23bfed5
unset GAS
node --experimental-strip-types scripts/prepare-release.mjs probe
```

For each row run the command above with that stage and GAS unset. Review the estimate. Repeat with GAS set to the selected decimal gas units for that call, at least the reported 20% margin. The pulse needs delayed execution funding beyond a minimal successful handle. The last JSON object contains call bytes, unsigned extrinsic, selected gas and inclusion fee estimate. Gas, storage and reservation costs need separate review. Attached value is zero and keepAlive is true. Stop if the runtime rejects these artifacts or the budget is uncertain.

| Stage | Call and payload | Required evidence before proceeding |
|---|---|---|
| probe | gear.uploadProgram with probe.wasm or gear.createProgram if that code exists. TARGET_SALT, empty 0x init | Verify finalized successful initialization, operator, active actor and TARGET_CODE. Export TARGET as the verified actor ID. |
| chronos | Same code selection with chronos.wasm and PROGRAM_SALT. Init is raw TARGET followed by 01 | Verify restricted init bytes, successful initialization, operator and CODE. Export PROGRAM and START as verified scheduler actor and deployment height. Run node scripts/preflight.mjs --network. |
| bind | gear.sendMessage to TARGET with fd followed by raw PROGRAM | Verify the one-time bind executed successfully and registry reply is 01. A wrong binding needs a fresh registry. |
| pulse | gear.sendMessage to PROGRAM with 08, raw REQUEST_ID and 0005010300ffff | Record transaction hash, queue ID and inclusion block. Verify Queued → Pending → Done with the --pulse procedure in release.md and inspect target effects separately. |

Preparation stops before signing. Before **each** submission obtain explicit deployment, budget and wallet approval. Decode the call against current metadata in the operator's trusted signing interface. Compare chain, method, operator, code bytes or ID, salt, destination, payload, gas, keepAlive and value. A wallet must construct a fresh signed extrinsic from the reviewed call. Never broadcast unsigned bytes. Record actual costs, finalized block/hash, extrinsic and events. Reconcile uncertain results before any retry. Do not send a second create via the browser.
