// Read-only Vara L1 checks. Talisman and SubWallet agree on this historical pin.
import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";
import { setTimeout as wait } from "node:timers/promises";
export const genesis =
  "0x525639f713f397dcf839bd022cd821f367ebcf179de7b9253531f8adbe5436d6";
export const endpoint = "wss://testnet.vara.network";
export async function check(url = endpoint) {
  const target = new URL(url);
  assert.equal(target.protocol, "wss:");
  console.log(new Date().toISOString(), target.host);
  console.log(await lookup(target.hostname, { all: true }));
  const socket = new WebSocket(url);
  let id = 0;
  function receive(event, send = () => {}) {
    return new Promise((resolve, reject) => {
      const controller = new AbortController();
      const timer = setTimeout(() => finish(Error("RPC timeout")), 12000);
      function finish(error, value) {
        clearTimeout(timer);
        controller.abort();
        if (error) reject(error);
        else resolve(value);
      }
      const options = { signal: controller.signal };
      socket.addEventListener(event, (e) => finish(null, e.data), options);
      for (const type of ["error", "close"])
        socket.addEventListener(
          type,
          () => finish(Error("WebSocket " + type)),
          options,
        );
      send();
    });
  }
  async function rpc(method, params = []) {
    const reply = JSON.parse(
      await receive("message", () =>
        socket.send(
          JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
        ),
      ),
    );
    assert.equal(reply.id, id);
    if (reply.error) throw Error(reply.error.message);
    return reply.result;
  }
  try {
    await receive("open");
    const chain = await rpc("system_chain"),
      hash = await rpc("chain_getBlockHash", [0]),
      properties = await rpc("system_properties"),
      health = await rpc("system_health");
    console.log({ chain, hash, properties, health });
    assert.equal(hash, genesis);
    assert.equal(chain, "Vara Network Testnet");
    assert.equal(String(properties.tokenSymbol), "TVARA");
    assert.equal(String(properties.tokenDecimals), "12");
    assert.equal(Number(properties.ss58Format ?? properties.ss58format), 137);
    assert.equal(health.isSyncing, false);
    assert(health.peers > 0);
    async function head() {
      const finalized = await rpc("chain_getFinalizedHead");
      const header = await rpc("chain_getHeader", [finalized]);
      const height = Number(header.number);
      assert(Number.isSafeInteger(height) && height > 0);
      assert.equal(await rpc("chain_getBlockHash", [height]), finalized);
      const timestamp = await rpc("state_getStorage", [
        "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb",
        finalized,
      ]);
      const millis = Number(
        Buffer.from(timestamp.slice(2), "hex").readBigUInt64LE(),
      );
      console.log({
        height,
        finalized,
        parent: header.parentHash,
        time: new Date(millis).toISOString(),
      });
      assert(Math.abs(Date.now() - millis) < 120000, "Stale finalized block");
      return height;
    }
    const first = await head();
    await wait(15000);
    assert((await head()) > first, "No finality advance in sample");
  } finally {
    socket.close();
  }
}
if (import.meta.main) {
  try {
    await check(process.env.RPC || endpoint);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
