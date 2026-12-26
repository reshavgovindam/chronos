import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import pg from "pg";
import assert from "node:assert/strict";
import { localRPC, localGenesis } from "./network.mjs";
const { env, receipts, transactions, head } = JSON.parse(
  readFileSync("reports/commission/finalized.json"),
);
assert.equal(env.RPC, localRPC);
assert.equal(env.GENESIS, localGenesis);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const start = transactions[0].block;
  for (const stop of [
    transactions.find((t) => t.stage === "halt").block,
    head.height,
    head.height,
  ]) {
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/index.ts"],
      {
        env: {
          ...process.env,
          CHRONOS_NETWORK: "gear-dev",
          RPC: localRPC,
          GENESIS: localGenesis,
          PROGRAM: env.PROGRAM,
          START: String(start),
          CHRONOS_STOP_HEIGHT: String(stop),
        },
        timeout: 90000,
        stdio: "inherit",
      },
    );
    const cursor = (await db.query("select * from cursor_state")).rows[0];
    assert.equal(cursor.height, stop);
    assert.equal(cursor.network, localGenesis + env.PROGRAM);
    if (stop === head.height) assert.equal(cursor.hash, head.finalized);
    const rows = (
      await db.query("select * from receipts order by block,ordinal")
    ).rows;
    const expected = receipts
      .filter((r) => r.block <= stop)
      .map(({ block, ordinal, hash, ...fields }) => ({
        block,
        ordinal,
        owner: env.OWNER,
        data: { ...fields, blockHash: hash },
      }));
    assert.deepEqual(rows, expected);
    console.log(
      "PASS",
      cursor.height,
      cursor.hash,
      rows.length,
      "matching finalized receipts",
    );
  }
} finally {
  await db.end();
}
