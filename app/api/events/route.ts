import pg from "pg";
import { phases } from "../../../sdk.ts";
import { limit } from "../../rate.ts";
const allow = limit(240, 60000);
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
  allowExitOnIdle: true,
  connectionTimeoutMillis: 2500,
  statement_timeout: 4000,
});
export async function GET(req: Request) {
  if (process.env.NEXT_PUBLIC_SHOWCASE === "1")
    return new Response(null, { status: 503 });
  if (!allow())
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  const params = new URL(req.url).searchParams;
  const job = params.get("job"),
    phase = params.get("phase"),
    q = params.get("q") ?? "",
    before = params.get("before");
  if (
    (job !== null && (!/^\d{1,3}$/.test(job) || +job > 127)) ||
    (phase && !phases.includes(phase)) ||
    q.length > 140 ||
    (before !== null && !/^\d{1,10}-\d{1,10}$/.test(before))
  )
    return new Response(null, { status: 400 });
  try {
    if (process.env.DATABASE_URL) {
      const source =
        params.get("view") === "jobs"
          ? "(select distinct on ((data->>'job')::int) * from receipts order by (data->>'job')::int,block desc,ordinal desc) latest"
          : "receipts";
      const { rows } = await pool.query(
        `select height,network,hash,(select coalesce(json_agg(data || jsonb_build_object('ordinal',ordinal,'owner',owner,'block',block) order by block desc,ordinal desc),'[]') from
(select * from ${source} where ($1::int is null or (data->>'job')::int=$1)
and ($2::text is null or data->>'phase'=$2)
and ($3::text='' or strpos(lower(concat_ws(' ',owner,block, data->>'message',data->>'blockHash',data->>'raw')),lower($3))>0)
and ($4::bigint is null or (block,ordinal)<($4,$5::bigint))
order by block desc,ordinal desc limit 200) t) events from cursor_state where hash is not null`,
        [job, phase || null, q, ...(before?.split("-") ?? [null, null])],
      );
      const { GENESIS, PROGRAM } = process.env;
      if (
        (GENESIS || PROGRAM || process.env.CHRONOS_ENFORCE_PINS === "1") &&
        (!GENESIS || !PROGRAM || rows[0]?.network !== GENESIS + PROGRAM)
      )
        return new Response(null, { status: 503 });
      if (rows.length)
        return Response.json(rows[0], {
          headers: { "Cache-Control": "no-store" },
        });
    }
  } catch {}
  return new Response(null, { status: 503 });
}
