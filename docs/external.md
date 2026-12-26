# Network boundaries

The only public wallet use is optional read-only account sharing via the browser extension API. The browser contacts wss://rpc.vara.network directly and pins the identity defined in app/network.ts. It never falls back to another chain. The extension sees the site origin. The RPC provider receives the selected public account storage query and connection metadata. The selected address is not sent to CHRONOS servers or stored as a site credential. The transferable display subtracts the greater of the minimum balance and uncovered freeze from free funds, floored at zero. Other fees and runtime rules may further limit transfers.

A missing or stale head, unhealthy node or identity mismatch suppresses the balance. Revoke persistent site permissions inside the extension if necessary. Only share accounts you intend to inspect. Never give the site a private key or recovery phrase.

The historical testnet endpoint remains unavailable at the last DNS check. See reports/live/network.md. The separate development profile uses ws://127.0.0.1:19944, a pinned genesis, runtime and zero peers. Do not use a development signature on any public chain. The commissioning runner is excluded from normal builds and requires separate explicit local authorization. No command is needed to sign for the public showcase.

The registry constructor pins the predicted scheduler ID. The scheduler constructor takes the registry ID and 01. Check both actors and their common initializer. Binding is pending until the registry replies 01 to f9 at a finalized block. A queue ID alone says nothing about an eventual target effect. Always isolate the database by genesis plus scheduler ID. See reports/hardening/README.md for the full protocol and docs/native-operations.md for services.
