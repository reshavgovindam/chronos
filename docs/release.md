# CHRONOS v0.2.0-commissioned

[Explore CHRONOS](https://chronos-pi-liard.vercel.app/) · [Commissioning report](https://github.com/reshavgovindam/chronos/blob/v0.2.0-commissioned/reports/commission/README.md)

## What's live

The Mainnet panel checks Vara's chain name, genesis, network type, token metadata, runtime family, node health, header hash and timestamp. It shows the latest verified finalized height. Connect a Substrate-compatible browser extension to share accounts, select one and inspect the address and keep-alive transferable balance at a finalized block. Switching clears the previous balance. Disconnect clears the site's selection. No transaction or signature is requested. A personal wallet is optional.

## What's local

Studio and Scheduler simulate drafts. Observatory and Archive display five recorded local Wasm receipts for the membership example. The separate development blockchain rehearsal finalized 19 transactions including a deliberately rejected duplicate, with 33 scheduler receipts across seven jobs. Neither dataset represents Mainnet execution.

The local lab now exposes emergency pause, manual resumption, uncertain-result reconciliation, capacity, funding windows and slot collision checks. The native PostgreSQL service templates cover backups, monitored backfill, cursor recovery and API traffic limits. The isolated v0.3 recovery and rotation experiments are outside the commissioned pair.

## Verification and limits

Run the pinned build, then `sha256sum -c reports/commission/SHA256SUMS`, `node --experimental-strip-types scripts/commission-check.mjs` and `node scripts/hardening-budget.mjs --commission`. Test the separate experimental scheduler with `bash scripts/rc.sh`. The commissioning estimate of 15.50153188728 VARA applies to the measured limits of the original two actors. It is a planning figure, not a current fee guarantee or a budget for the experimental scheduler.

Mainnet program deployment and transaction submission remain disabled. No independent audit clearance. Open native dependencies and governance risks are documented in SECURITY.md. Recheck funding, exact runtime behavior, operational readiness and audit remediation before considering any future public transaction.
