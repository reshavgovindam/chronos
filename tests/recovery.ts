import pg from "pg";
import assert from "node:assert/strict";
import { commitBlock } from "../scripts/projection.ts";
import { readFileSync } from "node:fs";
const connectionString = process.env.REHEARSAL_DB;
if (!connectionString || new URL(connectionString).pathname != "/chronos_drill")
  throw Error("Dedicated rehearsal database required");
const connect = async () => {
  const db = new pg.Client({ connectionString });
  await db.connect();
  return db;
};
let db = await connect();
await db.query(readFileSync("db/001.sql", "utf8"));
await db.query("insert into cursor_state values(true,'demo',99,null)");
const event = {
  ordinal: 3,
  owner: "alice",
  payload: "0x4348010000000104000800000001000000",
};
assert(await commitBlock(db, "demo", 100, "a", "parent", [event]));
await assert.rejects(
  commitBlock(db, "demo", 101, "b", "a", [
    event,
    { ...event, ordinal: 4, payload: "broken" },
  ]),
  /Invalid receipt/,
);
await db.end();
db = await connect();
assert.equal(
  (await db.query("select count(*) from receipts")).rows[0].count,
  "1",
);
assert.equal(await commitBlock(db, "demo", 100, "a", "parent", [event]), false);
await assert.rejects(commitBlock(db, "other", 101, "b", "a", []), /network/);
await assert.rejects(
  commitBlock(db, "demo", 101, "b", "fork", []),
  /Discontinuous/,
);
await assert.rejects(
  commitBlock(db, "demo", 102, "c", "a", []),
  /Discontinuous/,
);
const v2 = {
  ...event,
  payload: "0x4348020003000004002e0000000200000001050701",
  message: "0xdef",
};
assert(await commitBlock(db, "demo", 101, "b", "a", [v2]));
process.env.DATABASE_URL = connectionString;
const { GET } = await import("../app/api/events/route.ts");
async function query(filter: string) {
  const response = await GET(
    new Request("http://localhost/api/events?" + filter),
  );
  assert.equal(response.status, 200);
  return (await response.json()).events;
}
assert.equal((await query("job=0")).length, 2);
assert.equal((await query("q=def&phase=Done"))[0].operation, 7);
assert.equal((await query("before=101-3"))[0].block, 100);
assert.equal((await query("view=jobs")).length, 1);
assert.equal((await query("view=jobs&phase=Queued")).length, 0);
assert.equal((await query("q=%25")).length, 0);
assert.equal(
  (await GET(new Request("http://localhost/api/events?before=bad"))).status,
  400,
);
console.log(
  "PASS receipt API latest state, raw lookup, filtering and cursor pagination",
);
assert.equal(
  (await db.query("select height from cursor_state")).rows[0].height,
  101,
);
await db.end();
console.log(
  "PASS rollback, reconnect, replay, network, parent, gap and resume",
);
const monitor = await connect();
process.env.GENESIS = "de";
process.env.PROGRAM = "mo";
const health = await import("../app/api/health/route.ts");
await monitor.query(
  "insert into index_health values(true,'demo',101,now(),now())",
);
assert.equal((await health.GET()).status, 200);
await monitor.query(
  "update index_health set advanced=now()-interval '4 minutes'",
);
assert.equal((await health.GET()).status, 503);
process.env.PROGRAM = "other";
assert.equal(
  (await GET(new Request("http://localhost/api/events"))).status,
  503,
);
await monitor.end();
console.log("PASS stalled finality, health and mixed network rejection");
