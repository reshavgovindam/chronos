import type pg from "pg";
import { decode } from "../sdk.ts";
type Receipt = {
  ordinal: number;
  owner: string;
  payload: string;
  message?: string;
};
export async function commitBlock(
  db: pg.Client,
  network: string,
  height: number,
  hash: string,
  parent: string,
  events: Receipt[],
) {
  await db.query("begin");
  try {
    const {
      rows: [cursor],
    } = await db.query("select * from cursor_state for update");
    if (!cursor || cursor.network !== network) throw Error("Wrong network");
    if (cursor.height === height && cursor.hash === hash) {
      await db.query("rollback");
      return false;
    }
    if (cursor.height !== height - 1 || (cursor.hash && cursor.hash !== parent))
      throw Error("Discontinuous finalized history");
    for (const { ordinal, owner, payload, message } of events) {
      if (!/^0x4348(?:01[0-9a-f]{28}|02[0-9a-f]{36})$/.test(payload))
        throw Error("Invalid receipt");
      await db.query("insert into receipts values($1,$2,$3,$4)", [
        height,
        ordinal,
        owner,
        {
          ...decode(Buffer.from(payload.slice(2), "hex")),
          raw: payload,
          blockHash: hash,
          message,
        },
      ]);
    }
    await db.query("update cursor_state set height=$1,hash=$2", [height, hash]);
    await db.query("commit");
    return true;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}
