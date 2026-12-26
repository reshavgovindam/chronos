import { GearApi } from "@gear-js/api";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { localRPC, admit } from "./network.mjs";
import { plan } from "./prepare-release.mjs";
import { decode, readRecord } from "../sdk.ts";
import { verifyPulse } from "./pulse.ts";
const record = JSON.parse(readFileSync("target/live/commissioning.json"));
const { env, transactions } = record;
const api = await GearApi.create({ providerAddress: localRPC });
const hash = async (n) => (await api.rpc.chain.getBlockHash(n)).toHex();
try {
  const head = await admit(api, env);
  assert.equal(head.mode, "gear-dev");
  assert.equal(record.anchor, await hash(1));
  for (const stage of ["probe", "chronos"]) {
    const p = plan(stage, env);
    assert.equal(await api.program.codeId(p.actor), p.codeId);
  }
  const start = transactions[0].block;
  const receipts = [],
    reads = [];
  for (let block = start; block <= head.height; block++) {
    const h = await hash(block),
      state = await api.at(h);
    const header = await api.rpc.chain.getHeader(h);
    assert.equal(header.hash.toHex(), h);
    assert.equal(header.parentHash.toHex(), await hash(block - 1));
    const events = Array.from(await state.query.system.events());
    for (const t of transactions.filter((t) => t.block === block)) {
      assert.equal(t.hash, h);
      assert.equal(await hash(t.identity.height), t.identity.finalized);
      const q = events.find(
        ({ event: e }) =>
          e.section === "gear" &&
          e.method === "MessageQueued" &&
          e.data[0].toHex() === t.queue,
      );
      assert.equal(q.event.data[1].toHex(), env.OWNER);
      assert.equal(q.event.data[2].toHex(), t.destination);
      const tx = (await api.rpc.chain.getBlock(h)).block.extrinsics[
        q.phase.asApplyExtrinsic.toNumber()
      ];
      assert.equal(tx.hash.toHex(), t.tx);
      assert(tx.isSigned);
      assert.equal(tx.signer.toHex(), "0x00" + env.OWNER.slice(2));
      assert.equal(
        tx.args[tx.method.method === "sendMessage" ? 1 : 2].toHex(),
        t.payload,
      );
    }
    for (const [ordinal, { event: e }] of events.entries()) {
      if (e.section !== "gear" || e.method !== "UserMessageSent") continue;
      const m = e.data[0].toJSON();
      if (
        ![env.PROGRAM, env.TARGET].includes(m.source) ||
        m.destination !== env.OWNER
      )
        continue;
      const t = transactions.find((t) => t.queue === m.details?.to);
      if (t) {
        assert.equal(m.source, t.destination);
        t.reply = {
          block,
          hash: h,
          id: m.id,
          payload: m.payload,
          code: m.details.code,
        };
      }
      if (m.source === env.PROGRAM && m.payload.startsWith("0x4348")) {
        const r = {
          block,
          hash: h,
          ordinal,
          message: m.id,
          raw: m.payload,
          ...decode(Buffer.from(m.payload.slice(2), "hex")),
        };
        console.error(block, r.job, r.phase, r.epoch, r.due);
        receipts.push(r);
      }
    }
  }
  async function read(block, payload, destination = env.TARGET) {
    const at = await hash(block);
    const r = await api.message.calculateReply({
      origin: env.OWNER,
      destination,
      payload,
      gasLimit: 5000000000n,
      value: 0,
      at,
    });
    assert(r.code.isSuccess);
    const raw = r.payload.toHex();
    reads.push({ block, at, destination, payload, raw });
    return raw;
  }
  const by = (stage) => transactions.find((t) => t.stage === stage);
  const rows = (id) => receipts.filter((r) => r.job === id);
  const status = await read(head.height, "0xf100", env.PROGRAM);
  console.error(
    "status",
    status,
    transactions.map((t) => [t.stage, t.reply?.code]),
  );
  writeFileSync(
    "target/live/proof-partial.json",
    JSON.stringify({ ...record, head, receipts, reads }, null, 2),
  );
  if (process.argv.includes("--inspect")) process.exitCode = 0;
  else {
    assert(!record.pending);
    for (const t of transactions) {
      assert(t.reply, t.stage);
      assert(
        t.stage === "duplicate" ? t.reply.code.error : t.reply.code.success,
        t.stage,
      );
    }
    assert.equal(await read(by("bind").block, "0xf9"), "0x01");
    assert.equal(by("bind").reply.payload, "0x02");
    assert.equal(by("halt").reply.payload, "0xf001");
    assert.equal(by("unhalt").reply.payload, "0xf000");
    verifyPulse(rows(0), 0);
    assert.equal(by("duplicate").payload, by("repeat").payload);
    assert.equal(new Set(receipts.map((r) => r.message)).size, receipts.length);
    assert.deepEqual(
      [...new Set(receipts.map((r) => r.job))],
      [0, 1, 2, 3, 4, 5, 6],
    );
    const trace = (id) =>
      rows(id)
        .map((r) => r.phase)
        .join();
    assert.equal(trace(5), "Queued,Pending,Queued,Pending,Queued,Pending,Done");
    assert.equal(trace(6), "Unfunded,Queued,Pending,Done");
    assert.equal(trace(2), "Queued,Paused,Queued,Pending,Done");
    assert.equal(trace(3), "Queued,Cancelled");
    assert(head.height > rows(3)[0].due);
    assert.equal(trace(4), "Queued,Pending,Unknown,Done");
    assert.equal(rows(4).at(-1).block, by("reconcile").block);
    for (const [job, slot, count] of [
      [1, 3, 3],
      [2, 4, 1],
      [3, 5, 0],
      [5, 6, 3],
      [6, 7, 1],
    ]) {
      const pending = rows(job).filter((r) => r.phase === "Pending");
      assert.equal(pending.length, count);
      const checkpoint = async (n) =>
        readRecord(Buffer.from((await read(n, "0xfc0" + slot)).slice(2), "hex"))
          .checkpoint;
      let previous = 0;
      for (const r of pending) {
        const q = rows(job).find(
          (v) => v.phase === "Queued" && v.epoch === r.epoch,
        );
        assert(r.block >= q.due);
        assert.equal(await checkpoint(r.block - 1), previous);
        assert.equal(await checkpoint(r.block), r.block);
        previous = r.block;
      }
      assert.equal(await checkpoint(head.height), previous);
      if (count) assert.equal(rows(job).at(-1).phase, "Done");
    }
    assert.equal(status, "0xf100011079");
    writeFileSync(
      "reports/commission/finalized.json",
      JSON.stringify({ ...record, head, receipts, reads }, null, 2) + "\n",
    );
    console.log("PASS", head.height, transactions.length, receipts.length);
  }
} finally {
  await api.disconnect();
}
