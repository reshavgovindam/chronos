# Security boundary

This is experimental software with no independent audit clearance. Keep custody, transfers and financially consequential governance disabled. Report concerns privately to the maintainer. Exclude credentials, private transaction data and unredacted dumps.

## Public application

The showcase requests account visibility only after a user action. It reads public finalized Mainnet data from a single pinned RPC. That provider can observe account queries and is trusted for finality. Use independent infrastructure for sensitive verification. The recorded receipt archive and simulation are separate from live data. The build omits the development transaction desk, disables the lab and event database routes, and the transaction adapter rejects Mainnet and showcase profiles.

## Commissioned programs

One immutable operator controls a pinned scheduler and registry pair. Jobs use permanent request keys, 16 active slots and 128 lifetime IDs. Protect the operator separately. Existing v0.2 actors cannot recover a lost key or rotate in place. A global halt pauses queued work while already dispatched effects can settle. Snapshot jobs after a halt because no per-job bulk event is emitted. Never replay uncertain effects. Use journal reconciliation and keep jobs frozen when evidence is missing. The demo registry uses shared resources and unweighted public ballots. Avoid overlapping writes. Cancel does not undo effects. Receipt fields omit the original key. Correlate transaction, queue, destination, block and effect.

## Native services and future work

Read [the RustSec dispositions](reports/hardening/RustSec.md) and [dependency paths](reports/hardening/dependency-paths.txt). The release Wasm graph excludes the identified vulnerable versions. The native toolchain retains 16 open dispositions and two unsoundness warnings. Use only trusted embedded Wasm in isolated loopback labs without credentials. Browser origin checking is insufficient for public exposure. Do not proxy the lab. Use restricted database roles, monitor the finalized cursor and keep independent backups. Follow [incident recovery](docs/native-operations.md).

The [experimental authority design](docs/rc-03.md) needs independent review of guardian compromise, migration destination verification, slot lifetimes, async delivery, recovery timing and gas at capacity. It has only local compiled tests. No public asset deployment is approved.
