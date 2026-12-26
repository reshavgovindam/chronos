Demo-only. No keys or value transfers. Release blocked pending independent audit and network validation.

## Threat review
Untrusted callers can forge bytes, reorder commands and consume slots. Owner and self checks protect existing jobs. Sequential IDs never recycle. The 16 per owner and 128 total limits are lifetime quotas. Sybil exhaustion remains a release blocker. Repeating legacy creates produces distinct jobs. Restricted initialization rejects unkeyed creates and admits only the initializer. A duplicate keyed request traps before scheduling. Check finalized receipts before submitting again.

A trusted probe can be invoked by anyone. Shared counter state is unsuitable for financial conditions. Source checks authenticate the program, never truthfulness. A lying busy response could cause duplicate effects. Bind reviewed code and require target-side idempotency before broadening integration. Never replay Unknown automatically. Reconcile externally against the original request and target logs.

Inspect program ID and genesis out of band. Parent checks cannot detect a malicious RPC serving an internally consistent false chain. Avoid exposing the index publicly until rate limiting, separate database roles, retention and monitoring are in place. Owner addresses are public. Keep connection strings and dumps restricted. The native setup provisions separate reader and writer roles. The database administrator remains responsible for migrations and dumps.

A very low gas message can trap before state publication. Inspect finalized snapshots, use missed-wake recovery only on Queued, and investigate expired Pending before any replacement. Test runtime cost drift and high storage occupancy before deployment. No independent audit has occurred.

## Adversarial follow-up
Restricted mode reduces slot exhaustion risk but concentrates authority in the initializer and retains the lifetime limit. Controls must have exactly the defined length. Duplicate requests, non-owner controls, malformed envelopes and stale generations were exercised in gTest. Target identity and request correlation remain mandatory. A hostile live RPC, compromised extension, malicious target and chain-specific gas behavior require separate assessment. The client cannot authenticate local storage. Review unsigned bytes even for restored drafts. No seed phrase or signing secret is accepted. This is an internal review.

## Record and replay boundaries
The registry initializer may bind one scheduler once. Verify the actor ID first. Only that actor can run operations 6–17. The independent registry clock guards early unlocks and ballot finalization. Ballots are public, capped at 32 distinct actors and have no Sybil defense or token weighting. Never use the vote result for valuable actions. A record slot is a numeric application resource, without built-in identity or payment enforcement. Anyone can read records. Cancel does not reverse existing grants or seals. Different jobs can affect the same slot. Use unique slots and inspect results before reusing them.

CHRONOS_LAB=1 enables a local process runner. Keep it on trusted loopback only. Origin checks are browser protections, not authentication. The handler uses a fixed executable without shell evaluation, constrained numeric and hex commands, at most 64 entries and 2,048 blocks, one in-flight replay per process and a timeout. Do not proxy this route publicly. Browser storage is editable. Uploaded JSON imports data only. The archive byte check verifies consistency with decoded fields. It does not prove consensus or target truthfulness.

## Release candidate review

Reviewed scheduler state transitions, registry authority, wallet handoff, browser lab, projection, native roles and publication boundary. The wallet now checks signing method bytes, account and genesis, limits each review to one submission within two minutes, and matches queue participants. A disconnected UI does not revoke extension authorization or undo an outstanding transaction. Review the extension display. The gas ceiling limits units, not total fees. The server denies framing and the explorer rejects mismatched pinned networks.

A restored writer checks its stored cursor against the RPC before resuming. The pulse checker trusts the archive. Receipt bytes omit request IDs, so isolate the commissioning request and cross-check its extrinsic. Do not infer a successful target effect from queue inclusion. Keep the lab private and live funds disabled. See reports/rc.md for untested boundaries.
