import { GearApi } from "@gear-js/api";
import pg from "pg";
import { commitBlock } from "./projection.ts";
import { setTimeout as wait } from "node:timers/promises";
const { GENESIS, RPC, PROGRAM, DATABASE_URL, START } = process.env;
if (
  !GENESIS ||
  !RPC ||
  !DATABASE_URL ||
  !PROGRAM ||
  !/^0x[0-9a-f]{64}$/.test(PROGRAM) ||
  !START ||
  !Number.isSafeInteger(+START) ||
  +START < 1
)
  throw Error("Configure RPC PROGRAM DATABASE_URL START");
const stop = process.env.CHRONOS_STOP_HEIGHT
  ? Number(process.env.CHRONOS_STOP_HEIGHT)
  : undefined;
if (stop !== undefined && (!Number.isSafeInteger(stop) || stop < +START))
  throw Error("Invalid stop height");
import { networks, identity } from "../app/network.ts";
const mode = process.env.CHRONOS_NETWORK ?? "testnet";
if (mode !== "testnet" && mode !== "gear-dev" && mode !== "mainnet")
  throw Error("Explicit network profile required");
if (networks[mode].genesis !== GENESIS || networks[mode].url !== RPC)
  throw Error("Endpoint mismatch");
const watchdog = setInterval(() => {
  if (Date.now() - progress > 90000) {
    console.error("Index stalled");
    process.exit(75);
  }
}, 5000);
let progress = Date.now();
const api = await GearApi.create({ providerAddress: RPC });
if (api.genesisHash.toHex() !== GENESIS) throw Error("Genesis mismatch");
await identity(api, mode);
if (mode === "mainnet" || process.env.CHRONOS_ENFORCE_PINS === "1") {
  if (
    !process.env.CODE ||
    (await api.program.codeId(PROGRAM as `0x${string}`)) !== process.env.CODE ||
    api.specVersion !== Number(process.env.SPEC_VERSION)
  )
    throw Error("Runtime or program mismatch");
}
const runtime = api.specVersion;
const db = new pg.Client({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 6000,
  statement_timeout: 15000,
});
db.on("error", () => process.exit(75));
await db.connect();
const network = api.genesisHash.toHex() + PROGRAM;
await db.query(
  "insert into cursor_state values(true,$1,$2,null) on conflict do nothing",
  [network, +START - 1],
);
let first = true;
let lastHealth = 0;
let backoff = 1000;
while (true) {
  try {
    const finalHash = await api.rpc.chain.getFinalizedHead();
    const head = await api.rpc.chain.getHeader(finalHash);

    if (head.hash.toHex() !== finalHash.toHex() || api.specVersion !== runtime)
      throw Error("Network changed");
    progress = Date.now();
    backoff = 1000;
    if (progress - lastHealth >= 5000) {
      await identity(api, mode);
      if (
        (await api.rpc.chain.getBlockHash(head.number.toNumber())).toHex() !==
        finalHash.toHex()
      )
        throw Error("Finalized fork");
      if (
        Math.abs(
          Date.now() - (await api.query.timestamp.now.at(finalHash)).toNumber(),
        ) > 120000
      )
        throw Error("Stale finality");
      const written = await db.query(
        "insert into index_health values(true,$1,$2,now(),now()) on conflict(singleton) do update set observed=now(), advanced=case when index_health.finalized < excluded.finalized then now() else index_health.advanced end, finalized=excluded.finalized where index_health.network=excluded.network and index_health.finalized<=excluded.finalized",
        [network, head.number.toNumber()],
      );
      if (written.rowCount !== 1)
        throw Error("Monitor network or height mismatch");
      lastHealth = progress;
    }
    const {
      rows: [cursor],
    } = await db.query("select * from cursor_state");
    if (cursor.network !== network) throw Error("Wrong projection");
    if (cursor.height > head.number.toNumber())
      throw Error("Archive behind cursor");
    if (first) {
      if (
        cursor.height < +START - 1 ||
        cursor.height > head.number.toNumber() ||
        (cursor.hash === null
          ? cursor.height !== +START - 1
          : cursor.hash !==
            (await api.rpc.chain.getBlockHash(cursor.height)).toHex())
      )
        throw Error("Stored cursor does not match finalized archive");
      first = false;
    }
    if (stop !== undefined && cursor.height >= stop) break;
    const h = cursor.height + 1;
    if (h > head.number.toNumber()) {
      await wait(3000);
      continue;
    }
    const hash = await api.rpc.chain.getBlockHash(h);
    const header = await api.rpc.chain.getHeader(hash);
    if (header.number.toNumber() !== h || header.hash.toHex() !== hash.toHex())
      throw Error("Header mismatch");
    const records = await (await api.at(hash)).query.system.events();
    const batch = [];
    for (const [i, { event }] of Array.from(records).entries()) {
      if (event.section !== "gear" || event.method !== "UserMessageSent")
        continue;
      const m = event.data[0] as unknown as Record<string, { toHex(): string }>;
      if (m.source.toHex() !== PROGRAM) continue;
      const raw = m.payload.toHex();
      if (!/^0x43480[12]/.test(raw)) continue;
      batch.push({
        ordinal: i,
        owner: m.destination.toHex(),
        payload: raw,
        message: m.id.toHex(),
      });
    }
    await commitBlock(
      db,
      network,
      h,
      hash.toHex(),
      header.parentHash.toHex(),
      batch,
    );
  } catch (e) {
    if (
      !(e instanceof Error) ||
      !/WebSocket is not connected|disconnected|connection closed|ECONNRESET|socket hang up/i.test(
        e.message,
      )
    )
      throw e;
    console.warn(
      "RPC interrupted. Waiting to verify identity and cursor before resuming.",
    );
    first = true;
    lastHealth = 0;
    await wait(backoff);
    backoff = Math.min(15000, backoff * 2);
  }
}

clearInterval(watchdog);
await db.end();
await api.disconnect();
