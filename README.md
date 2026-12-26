# CHRONOS · An Exhibition of Programmable Time

**Reshav Govindam** · A visual workflow editor and experimental block scheduler for Vara.

Design a graph, set the delay between calls and trace what happens when the target replies. The Rust scheduler uses delayed messages, gas reservations and correlated replies. The browser lets you inspect each step.

**[Open the public showcase](https://chronos-pi-liard.vercel.app/) · [Try a template](https://chronos-pi-liard.vercel.app/#templates) · [Inspect recorded receipts](https://chronos-pi-liard.vercel.app/#archive)**

**Execution status — recorded local Wasm.** No deployed program, signed transaction or live execution has been verified. The [Vara L1 testnet connectivity report](reports/external.md) records the unavailable RPC endpoints. No funds or wallet are needed to explore CHRONOS.

![CHRONOS Studio showing a conditional workflow with two branches](reports/views/1440-studio.jpg)

## Explore the demonstration

[Five-block membership walkthrough](docs/showcase.md) · [Desktop and mobile gallery](reports/views) · [Verification](reports/rc.md) · [Security limitations](SECURITY.md)

| Room | Try it |
|---|---|
| Studio | Edit up to eight steps, connect true and false branches, undo changes and export a draft. |
| Templates | Explore seven stateful examples and eight diagnostic plans. Examples include membership expiry, cooldowns, ballots, timed permits and service recovery. |
| Scheduler | Adjust delays and budgets and inspect the unsigned bytes. Local mode also runs the compiled programs in gTest. |
| Observatory | Follow two scheduled calls through five recorded local receipts. |
| Archive | Filter by phase, inspect raw receipt bytes and export the history. |

The public showcase uses a [recorded local session](app/recording.json) for Membership expiry. Editing a draft does not alter that recording. The showcase has no wallet authorization, public Wasm runner or live database feed.

## Production verification

On 26 December 2026, the Vercel deployment of [v0.1.0-showcase](https://github.com/reshavgovindam/chronos/releases/tag/v0.1.0-showcase) passed anonymous Chromium checks across all seven rooms at 1440 × 960 and 390 × 844. Checks covered artwork loading, WebGL scroll and manual rotation, all 15 template entries, editing a membership workflow and opening its unsigned draft.

Observatory and Archive displayed the five recorded gTest receipts. All five decoded correctly and the exported receipts matched the bundled recording. No wallet controls, RPC requests or WebSocket activity were observed. The showcase returned HTTP 403 for POST /api/lab and 503 for GET /api/events.

## Run the showcase locally

Use Linux with Node 22.24.0 and npm 10.9.9. Start in a fresh checkout of this repository.

```sh
npm ci --ignore-scripts
npm run showcase
NEXT_PUBLIC_SHOWCASE=1 npm start -- -H 127.0.0.1 -p 3000
```

Open [Templates](http://127.0.0.1:3000/#templates). This mode requires only Node and npm. Stop the server before switching modes. [Hosting configuration](docs/hosting.md)

## Run your own Wasm workflows

For the full lab use Ubuntu 24.04 amd64, Node and npm as above, rustup, a native compiler and PostgreSQL 16. Install system prerequisites on a fresh Ubuntu machine with administrator permission. The lab itself runs as an unprivileged user.

```sh
sudo apt-get update
sudo apt-get install -y build-essential pkg-config libssl-dev clang cmake curl openssl
rustup toolchain install 1.100.1 --target wasm32v1-none
rustup override set 1.100.1
scripts/install-pg16.sh
npm ci --ignore-scripts
CARGO_PROFILE_DEV_DEBUG=0 CARGO_BUILD_JOBS=3 bash scripts/contracts.sh
node scripts/preflight.mjs
node --experimental-strip-types tests/release.mjs
npm test
npm run build
bash scripts/drill.sh
npx playwright install --with-deps chromium
npm run browser
scripts/local.sh start
node --experimental-strip-types scripts/integrate.ts
```

Open [Scheduler](http://localhost:3000/#scheduler). Use **Schedule locally**, then **Advance blocks**. Select **Local Wasm session** in Observatory and Archive. The browser command log drives a fresh deterministic replay in the lab. Production scheduling on a deployed chain would instead depend on network blocks.

See the [operator guide](docs/operations.md), [release gates](docs/release.md) and [read-only commissioning procedure](docs/external.md). No command above submits a transaction.

## Native PostgreSQL

The installer reuses a system PostgreSQL 16 or extracts Ubuntu packages under `~/.local/share/chronos/pg16`. Docker is unnecessary. Run commands from the same checkout.

```sh
scripts/local.sh health
scripts/local.sh backup
scripts/local.sh stop
```

The native cluster is shared across checkouts for one Linux user. It listens on a private Unix socket under `~/.local/share/chronos/native16`. The API uses a reader login. The writer is separate and never starts automatically. Restore trusted archives with `scripts/local.sh restore FILE` into a separate recovery database. A missing finalized projection returns HTTP 503 from /api/events.

## Architecture
Studio → sdk.ts → unsigned bytes → separately authorized Gear message → scheduler → reserved delayed self wake → probe → correlated reply → next reservation or terminal state.

Owner receipts → finalized Gear system events → scripts/index.ts → PostgreSQL → GET /api/events?job=0 → Studio. Only the chain drives jobs. Index downtime affects visibility. A single worker checks genesis plus program identity, follows parents, and commits each height alongside its receipts. RPC finality is trusted. API returns the latest 200 matching snapshots in descending height and event ordinal. Missing projection returns 503.

## Legacy wire protocol v1

For the record protocol and mandatory scheduler binding see [operations](docs/operations.md).
Initialize probe with empty bytes. For restricted mode initialize chronos with the 32-byte probe actor ID followed by byte 1. The original 32-byte initialization retains open demo behavior. Restricted creates require the deployer and use byte 8, a unique 16-byte request ID and the entire legacy create below. IDs are scoped to the caller and consumed on accepted creation. Commands are raw unsigned octets. Creation uses 0, delay (1–255 blocks), cycles (1–8), dispatch cap (1–32), then one to eight triples of operation, true destination, false destination. Destinations are strictly later zero-based steps or 255 for cycle completion. Step zero begins each cycle. Operations 0 through 5 confirm, return false, report no-effect busy, increment shared counter, test even parity, or return malformed status. Replies 0 and 1 select branches, 2 permits two retries with two and four block delays. All other results become Unknown. No automatic replay after uncertainty.

Controls use opcode and job byte, plus delay for reschedule. 1 pause, 2 resume, 3 cancel, 4 reschedule, 5 expire pending after 32 blocks, 6 flag a missed wake more than 32 blocks overdue, 7 snapshot. Only owner controls are accepted. Resume funds a new generation. Pending cannot be rolled back. Unknown can be abandoned by cancellation after external review. Opcode 9 is private and includes the little-endian generation. Receipts are CH, version 1, job, phase, step, cycles left, dispatches left, retries, then little-endian u32 due height and generation. See sdk.ts for phase order. Due only has scheduling meaning in Queued or Pending.

## Integration
```sh
npm run cli -- list
npm run cli -- preview 7
npm run cli -- encode 0
npm run cli -- control 4 0 10
npm run cli -- events http://localhost:3000 0
node --experimental-strip-types scripts/bench.ts
```

Import keyedCreate, hex, control, decode and history from sdk.ts in TypeScript integrations. Example for an authorized operator preparing an unsigned message with Gear JS

```ts
// Retain one 16-byte request ID per intended create across retries.
const payload = hex(keyedCreate(templates[0].plan, savedRequestId))
const tx = api.message.send({destination: programId, payload, gasLimit, value: 0})
```

Verify raw payload encoding and estimate gas on the intended runtime before any signing. A transaction hash alone cannot prove target execution.

## Operations
Run `bash scripts/drill.sh` for an isolated native PostgreSQL 16 recovery test. With verified testnet pins and the native server running, `scripts/local.sh index` checks the deployment and starts one foreground writer. Keep the writer paused during restore. Use `scripts/local.sh backup` and `scripts/local.sh restore FILE` as described above. A restored copy needs its own access grants. Compare cursor hashes against the finalized archive before changing connections. Always isolate databases by chain and program.

## Release gates
Inspect reports and SECURITY.md. Build artifacts under target/wasm32v1-none/release are gTest inputs. Before testnet verify runtime imports and optimizer, pin genesis, verify target code, estimate reservations and obtain spending and transaction approval. Rehearse all templates with finalized receipts, restart the index mid-block, compare owner snapshots and measure worst-case gas. For mainnet require audited permissions, migration and capacity policies, independently reproduced artifact hashes, monitored canary and explicit authorization. Halt new submissions on incident and pause queued work individually. No global rollback exists.

## Credits and rights

See [third-party notices and artwork provenance](THIRD_PARTY.md). The gallery image, procedural studies and installation remain part of the original exhibition. No endorsement by Vara or Gear is implied.

## License

Copyright © 2026 Reshav Govindam. CHRONOS software is licensed under the [GNU General Public License version 3 only](LICENSE) (SPDX `GPL-3.0-only`) without warranty. The [gallery artwork and screenshots](ARTWORK.md) have separate terms. [Third-party components](THIRD_PARTY.md) retain their original licenses.
