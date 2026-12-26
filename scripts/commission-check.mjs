// Offline consistency check of the captured RPC data. No keys or network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localGenesis, localRPC } from "./network.mjs";
import { verifyPulse } from "./pulse.ts";
import { decode, readRecord } from "../sdk.ts";
const read = (name) =>
  JSON.parse(readFileSync("reports/commission/" + name + ".json"));
const { head, transactions, receipts, env, reads } = read("finalized");
assert.equal(env.RPC, localRPC);
assert.equal(env.GENESIS, localGenesis);
assert.equal(transactions.length, 19);
const blocks = new Map();
function canonical(n, h) {
  assert.match(h, /^0x[a-f0-9]{64}$/);
  if (blocks.has(n)) assert.equal(blocks.get(n), h);
  blocks.set(n, h);
}
canonical(head.height, head.finalized);
for (const t of transactions) {
  const i = t.identity;
  assert.equal(i.genesis, localGenesis);
  assert.equal(i.runtime, "vara-testnet");
  assert.equal(i.version, 20200);
  assert.equal(i.chain, "Development");
  assert.equal(i.peers, 0);
  assert(
    i.height < t.block &&
      t.block <= t.reply.block &&
      t.reply.block <= head.height,
  );
  canonical(i.height, i.finalized);
  canonical(t.block, t.hash);
  canonical(t.reply.block, t.reply.hash);
  if (t.stage === "duplicate") {
    assert.equal(t.reply.code.error.execution, "UserspacePanic");
    assert.match(
      Buffer.from(t.reply.payload.slice(2), "hex").toString(),
      /duplicate create/,
    );
    assert.equal(
      t.payload,
      transactions.find((v) => v.stage === "repeat").payload,
    );
  } else assert(t.reply.code.success);
}
for (const k of ["tx", "queue", "stage"])
  assert.equal(new Set(transactions.map((t) => t[k])).size, 19);
for (const { block, hash, ordinal, message, raw, ...r } of receipts) {
  canonical(block, hash);
  assert(block <= head.height);
  assert.deepEqual(
    JSON.parse(JSON.stringify(decode(Buffer.from(raw.slice(2), "hex")))),
    r,
  );
}
assert.equal(new Set(receipts.map((r) => r.message)).size, receipts.length);
const rows = (id) => receipts.filter((r) => r.job === id);
verifyPulse(rows(0), 0);
const patterns = ["QPD", "QPQPQQPD", "QHQPD", "QC", "QPXD", "QPQPQPD", "UQPD"];
const names = {
  Queued: "Q",
  Pending: "P",
  Paused: "H",
  Unknown: "X",
  Unfunded: "U",
  Done: "D",
  Cancelled: "C",
};
assert.equal(receipts.length, patterns.join("").length);
for (const [id, pattern] of patterns.entries())
  assert.equal(
    rows(id)
      .map((r) => names[r.phase])
      .join(""),
    pattern,
  );
for (const r of reads) canonical(r.block, r.at);
for (const [job, slot] of [
  [1, 3],
  [2, 4],
  [3, 5],
  [5, 6],
  [6, 7],
]) {
  const value = (n) =>
    readRecord(
      Buffer.from(
        reads
          .find(
            (r) =>
              r.block === n &&
              r.destination === env.TARGET &&
              r.payload === "0xfc0" + slot,
          )
          .raw.slice(2),
        "hex",
      ),
    ).checkpoint;
  let prior = 0;
  for (const p of rows(job).filter((r) => r.phase === "Pending")) {
    assert.equal(value(p.block - 1), prior);
    assert.equal(value(p.block), p.block);
    prior = p.block;
  }
  assert.equal(value(head.height), prior);
}
const balances = read("balances");
for (const r of balances.checkpoints) canonical(r.block, r.at);
assert.equal(balances.checkpoints.at(-1).owner.reserved, "0");
console.log(
  "PASS captured development identities, 19 transactions, 33 receipts, 7 job traces and historical checkpoints",
);
