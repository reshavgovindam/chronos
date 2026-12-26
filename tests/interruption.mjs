// Disposable native cluster only. No accounts, program uploads or extrinsics.
import { createServer, connect } from "node:net";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import pg from "pg";
import { localRPC, localGenesis } from "../scripts/network.mjs";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
assert.equal(
  (await db.query("select count(*) from cursor_state")).rows[0].count,
  "0",
);
let online = true;
const sockets = new Set();
const proxy = createServer((client) => {
  if (!online) return client.destroy();
  const server = connect(19945, "127.0.0.1");
  sockets.add(client);
  client.on("close", () => {
    sockets.delete(client);
    server.destroy();
  });
  server.on("close", () => client.destroy());
  client.on("error", () => client.destroy());
  server.on("error", () => server.destroy());
  server.pipe(client);
  client.once("data", (chunk) => {
    server.write(
      chunk.toString("latin1").replace("127.0.0.1:19944", "127.0.0.1:19945"),
      "latin1",
    );
    client.pipe(server);
  });
});
await new Promise((resolve) => proxy.listen(19944, "127.0.0.1", resolve));
let writer;
const start = () =>
  spawn(process.execPath, ["--experimental-strip-types", "scripts/index.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      CHRONOS_NETWORK: "gear-dev",
      RPC: localRPC,
      GENESIS: localGenesis,
      PROGRAM: "0x" + "11".repeat(32),
      START: "1",
    },
  });
async function until(min) {
  for (let i = 0; i < 120; i++) {
    const r = (await db.query("select height,hash from cursor_state")).rows[0];
    if (r?.height >= min && r.hash) return r.height;
    if (writer.exitCode !== null) throw Error("Writer exited");
    await delay(250);
  }
  throw Error("No cursor progress");
}
async function stop() {
  if (writer && writer.exitCode === null && !writer.signalCode)
    await new Promise((resolve) => {
      writer.once("exit", resolve);
      writer.kill("SIGKILL");
    });
}
try {
  writer = start();
  const first = await until(1);
  online = false;
  for (const s of sockets) s.destroy();
  await delay(9000);
  online = true;
  const recovered = await until(first + 2);
  await stop();
  writer = start();
  const restarted = await until(recovered + 1);
  console.log(
    "PASS RPC disconnect, catch-up and hard process restart",
    first,
    recovered,
    restarted,
  );
} finally {
  await stop();
  proxy.close();
  await db.end();
}
