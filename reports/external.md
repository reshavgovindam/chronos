# External readiness · 2026-12-26 UTC

Read-only network checks around 10:10–10:13 UTC. No frontend changes, rebuild, deployment, publication or signed operation.

| Source | Observed result |
|---|---|
| [Gear SDK](https://github.com/gear-tech/gear/blob/6a2a3d4ece1c10d52b23a843de8445d03708c196/vara/sdk/gsdk/src/api.rs), [Gear JS](https://github.com/gear-tech/gear-js/blob/master/apis/gear/docs/getting-started.md) and [Polkadot Apps](https://github.com/polkadot-js/apps/blob/master/packages/apps-config/src/endpoints/testing.ts) | Vara L1 testnet default wss://testnet.vara.network on port 443 |
| Local external resolver, [Google](https://dns.google/resolve?name=testnet.vara.network&type=A) and Cloudflare DNS over HTTPS | ENOTFOUND and two status 3 NXDOMAIN responses with vara.network authority. The wiki domain resolved. Changing WSL DNS alone is unlikely to help. |
| [Gear testnet spec](https://github.com/gear-tech/gear/blob/6a2a3d4ece1c10d52b23a843de8445d03708c196/vara/node/res/vara_testnet.json) | Vara Network Testnet, vara_network_testnet, TVARA, 12 decimals, SS58 137. Both listed P2P bootnode names returned NXDOMAIN on Google DNS. Bootnodes are not RPC servers. |
| [SubWallet](https://github.com/Koniverse/SubWallet-ChainList/blob/master/packages/chain-list/src/data/ChainInfo.json) | INACTIVE. Alternate testnet.vara-network.io also returned NXDOMAIN. |
| [dRPC candidate](https://rpc.info/vara-testnet) | vara-testnet.drpc.org resolved. HTTPS system_chain returned HTTP 400, JSON-RPC error 11 Unknown network. WSS returned Unknown network as well. |
| [Talisman](https://github.com/TalismanSociety/chaindata/blob/main/dist/chains/byId/vara-testnet.json) and SubWallet | Historical genesis 0x525639f713f397dcf839bd022cd821f367ebcf179de7b9253531f8adbe5436d6. No live confirmation. |

No verified serving endpoint, node health, finalized height, hash, timestamp, runtime version, gas or fee. These observations cannot establish whether all private validators stopped. The [Vara L1 API](https://wiki.vara.network/docs/vara-network/api) mainnet example and [Vara.eth Hoodi](https://wiki.vara.network/docs/vara-eth/setup/networks) are different targets. Neither was substituted.
