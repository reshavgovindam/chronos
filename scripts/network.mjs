import assert from "node:assert/strict";
import { endpoint, genesis } from "./testnet-health.mjs";
export const localRPC = "ws://127.0.0.1:19944";
export const localGenesis =
  "0xd6409f9c999de2fee1f4c8787fecab2533d8ff20fe7649614ed80415b9cc7129";
export function profile({ RPC, GENESIS, CHRONOS_NETWORK = "testnet" }) {
  if (CHRONOS_NETWORK === "gear-dev") {
    assert.equal(RPC, localRPC);
    assert.equal(GENESIS, localGenesis);
    return "gear-dev";
  }
  assert.equal(CHRONOS_NETWORK, "testnet");
  assert.equal(RPC, endpoint);
  assert.equal(GENESIS, genesis);
  return "testnet";
}
export async function admit(api, env) {
  const mode = profile(env);
  assert.equal(api.genesisHash.toHex(), env.GENESIS);
  const system = api.rpc.system;
  const chain = String(await system.chain()),
    health = (await system.health()).toJSON();
  assert.equal(health.isSyncing, false);
  const runtime = String(api.runtimeVersion.specName),
    version = api.runtimeVersion.specVersion.toNumber();
  if (mode === "gear-dev") {
    assert.equal(chain, "Development");
    assert.equal(String(await system.chainType()), "Development");
    assert.equal(health.peers, 0);
    assert.equal(runtime, "vara-testnet");
    assert.equal(version, 20200);
  } else {
    assert.equal(chain, "Vara Network Testnet");
    assert(health.peers > 0);
    assert.equal(runtime, "vara");
  }
  const hash = await api.rpc.chain.getFinalizedHead();
  const header = await api.rpc.chain.getHeader(hash);
  assert.equal(header.hash.toHex(), hash.toHex());
  assert(header.number.toNumber() > 0, "Wait for local GRANDPA finality");
  return {
    mode,
    chain,
    genesis: env.GENESIS,
    runtime,
    version,
    peers: health.peers,
    height: header.number.toNumber(),
    finalized: hash.toHex(),
  };
}
