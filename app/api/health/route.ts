import pg from "pg";
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2,
  connectionTimeoutMillis: 2000,
  statement_timeout: 3000,
});
export const dynamic = "force-dynamic";
export async function GET() {
  const fail = () =>
    Response.json(
      { healthy: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  if (process.env.NEXT_PUBLIC_SHOWCASE === "1" || !process.env.DATABASE_URL)
    return fail();
  try {
    const {
      rows: [r],
    } = await pool.query(
      "select c.network,c.height,h.finalized,h.finalized-c.height as lag,extract(epoch from now()-h.observed)::int as age,extract(epoch from now()-h.advanced)::int as stalled from cursor_state c join index_health h using(network) where c.hash is not null",
    );
    if (
      !r ||
      !process.env.GENESIS ||
      !process.env.PROGRAM ||
      r.network !== process.env.GENESIS + process.env.PROGRAM
    )
      return fail();
    const healthy =
      r.lag >= 0 &&
      r.lag <= 10 &&
      r.age >= 0 &&
      r.age < 45 &&
      r.stalled >= 0 &&
      r.stalled < 120;
    return Response.json(
      { healthy, ...r },
      { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return fail();
  }
}
