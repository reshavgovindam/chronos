# Engineering verification · 26 December 2026

The commissioned contracts remain pinned by reports/wasm.sha256. All original reports/commission digests passed. The earlier commissioning demonstration used a disposable chain. This release pass made no blockchain submission.

- 8 engine and 20 paired Wasm cases passed. The separate RC exercise passed 3 recovery, rotation and isolation tests.
- 21 SDK and API cases passed. Network tests include changed genesis, lost peers, integer balance accounting, disabled profiles and process rate limits.
- Production webpack builds passed. Chromium passed 12 local and 3 showcase cases covering both layouts. Wallet tests used synthetic injected accounts. A separate browser check against the official RPC observed finalized block 38,843,463, read a synthetic address at finalized state and verified switching and disconnect. No signer invocation or submission RPC appeared. No personal wallet was used.
- A nine-second TCP interruption against an empty temporary Gear chain initially exposed a writer exit. After correction the cursor moved from 3 to 8 after reconnect and 9 after a forced process restart. The PostgreSQL test passed stale finality, network mismatch, role limits, corruption rollback and isolated restore checks. Service files passed systemd-analyze verify. Production database hosting and external alert delivery have not been exercised.
- RustSec database bc59f0e1a3b483937cc168f612e1fee83e0216ec still reports 64 matches across 44 IDs. No compatible targeted upgrade was selected. See reports/hardening/RustSec.md for 16 open native dispositions, two unsoundness warnings and mitigations. npm audit reported zero vulnerabilities. These checks provide no independent audit clearance.
