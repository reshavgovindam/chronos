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
const api = await GearApi.create({ providerAddress: RPC });
if (api.genesisHash.toHex() !== GENESIS) throw Error("Genesis mismatch");
const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
const network = api.genesisHash.toHex() + PROGRAM;
await db.query(
  "insert into cursor_state values(true,$1,$2,null) on conflict do nothing",
  [network, +START - 1],
);
let first = true;
while (true) {
  const head = await api.rpc.chain.getHeader(
    await api.rpc.chain.getFinalizedHead(),
  );
  const {
    rows: [cursor],
  } = await db.query("select * from cursor_state");
  if (cursor.network !== network) throw Error("Wrong projection");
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
}

await db.end();
await api.disconnect();
