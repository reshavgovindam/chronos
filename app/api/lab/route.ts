import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { decode, readRecord } from "../../../sdk";
const execute = promisify(execFile);
let busy = false;
export async function POST(req: Request) {
  if (
    process.env.NEXT_PUBLIC_SHOWCASE === "1" ||
    process.env.CHRONOS_LAB !== "1"
  )
    return new Response("Local lab disabled", { status: 403 });
  if (
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      req.headers.get("origin") || "",
    ) ||
    new URL(req.headers.get("origin")!).host !== req.headers.get("host") ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response("Loopback browser only", { status: 403 });
  if (busy) return new Response("Lab busy", { status: 429 });
  const length = Number(req.headers.get("content-length"));
  if (!length || length > 9000)
    return new Response("Session too large", { status: 413 });
  busy = true;
  try {
    const lines: unknown = await req.json();
    if (
      !Array.isArray(lines) ||
      lines.length > 64 ||
      lines.some(
        (x) =>
          typeof x !== "string" ||
          !/^([1-9]\d{0,2})(:(?:08|0[1-7]|0b|f0|fb|fc)(?:[0-9a-f]{2}){1,46})?$/.test(
            x,
          ) ||
          Number(x.split(":")[0]) > 750,
      ) ||
      lines.reduce((n, x) => n + (x.includes(":") ? 1 : Number(x)), 0) > 2048
    )
      return new Response("Use up to 64 commands and 2048 blocks per session", {
        status: 400,
      });
    const { stdout } = await execute(
      process.cwd() + "/target/debug/examples/lab",
      lines,
      {
        env: { NODE_ENV: "production", LANG: "C", RUST_BACKTRACE: "0" },
        timeout: 30000,
        maxBuffer: 1048576,
      },
    );
    const events: (ReturnType<typeof decode> & {
        block: number;
        ordinal: number;
        raw: string;
        message: string;
        owner: string;
      })[] = [],
      failures = [],
      records = [];
    const paused = new Set<number>();
    let halted = false;
    let height = 0,
      gas = 0;
    for (const line of stdout.trim().split("\n")) {
      const [kind, h, i, message, raw] = line.split(" ");
      if (kind === "halt") {
        halted = h === "1";
        if (halted)
          for (const r of events)
            if (
              r.phase === "Queued" &&
              events.find((e) => e.job === r.job) === r
            )
              paused.add(r.job);
      }
      if (kind === "end") {
        height = +h;
        gas = +i;
      }
      if (kind === "failed")
        failures.push("Block " + h + " rejected message " + i);
      if (kind !== "event") continue;
      const bytes = Buffer.from(raw, "hex");
      if (bytes[0] === 82) {
        records.push({ block: +h, ...readRecord(bytes) });
        continue;
      }
      paused.delete(bytes[3]);
      events.unshift({
        ...decode(bytes),
        block: +h,
        ordinal: +i,
        raw: "0x" + raw,
        message,
        owner: "gTest Alice",
      });
    }
    if (!height) throw Error();
    return Response.json({
      halted,
      pausedByHalt: [...paused],
      events,
      failures,
      records,
      height,
      gas,
    });
  } catch {
    return new Response(
      "Cannot replay Wasm. Check the lab executable and command limits.",
      { status: 422 },
    );
  } finally {
    busy = false;
  }
}
