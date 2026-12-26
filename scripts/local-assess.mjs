// Read only. Inspect earlier Gear dev history, never enqueue a message.
import { GearApi } from "@gear-js/api";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { admit, localRPC } from "./network.mjs";
import { plan } from "./prepare-release.mjs";
const { env, transactions } = JSON.parse(
  readFileSync("target/live/run.json", "utf8"),
);
const api = await GearApi.create({ providerAddress: localRPC });
try {
  const network = await admit(api, env);
  const out = {
    network,
    transactions: [],
    ed: String(api.consts.balances.existentialDeposit),
    price: String(api.valuePerGas),
  };
  assert.deepEqual(
    transactions.map((t) => t.stage),
    ["probe", "chronos", "bind"],
  );
  for (const t of transactions) {
    assert(t.block <= network.height);
    const hash = await api.rpc.chain.getBlockHash(t.block);
    assert.equal(hash.toHex(), t.hash);
    const at = await api.at(hash);
    const records = Array.from(await at.query.system.events());
    const q = records.find(
      ({ event: e }) =>
        e.section === "gear" &&
        e.method === "MessageQueued" &&
        e.data[0].toHex() === t.queue,
    );
    assert(q?.phase.isApplyExtrinsic);
    assert.equal(q.event.data[1].toHex(), env.OWNER);
    assert.equal(q.event.data[2].toHex(), t.destination);
    const tx = (await api.rpc.chain.getBlock(hash)).block.extrinsics[
      q.phase.asApplyExtrinsic.toNumber()
    ];
    assert.equal(tx.hash.toHex(), t.tx);
    assert.equal(tx.method.method, t.method);
    assert.equal(tx.args[t.stage === "bind" ? 1 : 2].toHex(), t.payload);
    const reply = records.find(
      ({ event: e }) =>
        e.section === "gear" &&
        e.method === "UserMessageSent" &&
        e.data[0].toJSON().details?.to === t.queue,
    );
    assert(reply);
    const msg = reply.event.data[0].toJSON();
    assert.equal(msg.source, t.destination);
    assert.equal(msg.destination, env.OWNER);
    assert(msg.details.code.success);
    assert.equal(msg.payload, t.stage === "bind" ? "0x01" : "0x");
    const balance = async (state, id) => {
      const d = (await state.query.system.account(id)).data;
      return {
        free: String(d.free),
        reserved: String(d.reserved),
        frozen: String(d.frozen),
      };
    };
    const prev = await api.at(await api.rpc.chain.getBlockHash(t.block - 1));
    out.transactions.push({
      ...t,
      reply: msg,
      programBalance: await balance(at, t.destination),
      before: await balance(prev, env.OWNER),
      after: await balance(at, env.OWNER),
    });
  }
  out.simulation = [];
  for (const gasLimit of [45000000000n, 60000000000n, 300000000000n]) {
    const r = await api.message.calculateReply({
      origin: env.OWNER,
      destination: env.PROGRAM,
      payload: plan("pulse", env).payload,
      gasLimit,
      value: 0,
      at: network.finalized,
    });
    out.simulation.push({ gasLimit: String(gasLimit), reply: r.toJSON() });
    assert(r.code.isSuccess);
  }
  console.log(JSON.stringify(out, null, 2));
} finally {
  await api.disconnect();
}
