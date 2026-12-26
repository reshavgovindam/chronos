import { expect, it, vi, afterEach } from "vitest";
import { POST } from "../app/api/lab/route";
afterEach(() => vi.unstubAllEnvs());
const call = (lines: string[], host = "127.0.0.1:3000") => {
  const body = JSON.stringify(lines);
  return POST(
    new Request("http://127.0.0.1:3000/api/lab", {
      method: "POST",
      body,
      headers: {
        origin: "http://127.0.0.1:3000",
        host,
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(body)),
      },
    }),
  );
};
it("isolates the lab from showcase, other hosts and invalid bytes", async () => {
  vi.stubEnv("CHRONOS_LAB", "1");
  vi.stubEnv("NEXT_PUBLIC_SHOWCASE", "1");
  expect((await call(["1"])).status).toBe(403);
  vi.stubEnv("NEXT_PUBLIC_SHOWCASE", "0");
  expect((await call(["1"], "external.example")).status).toBe(403);
  expect((await call(["1:00ff"])).status).toBe(400);
  expect((await call(["750", "750", "750"])).status).toBe(400);
});
it("replays a bounded pulse with a minimal native child environment", async () => {
  vi.stubEnv("CHRONOS_LAB", "1");
  vi.stubEnv("NEXT_PUBLIC_SHOWCASE", "0");
  const response = await call([
    "42:08" + "11".repeat(16) + "0005010300ffff",
    "15",
  ]);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.failures).toEqual([]);
  expect(body.events.map((e: { phase: string }) => e.phase)).toEqual([
    "Done",
    "Pending",
    "Queued",
  ]);
});
it("halts, lifts, resumes and reconciles with the compiled scheduler", async () => {
  vi.stubEnv("CHRONOS_LAB", "1");
  vi.stubEnv("NEXT_PUBLIC_SHOWCASE", "0");
  const lines = ["80:08" + "99".repeat(16) + "0005010105ffff", "40:f001", "8"];
  const paused = await (await call(lines)).json();
  expect(paused.halted).toBe(true);
  expect(paused.pausedByHalt).toEqual([0]);
  const result = await (
    await call([...lines, "40:f000", "80:0200", "7", "40:0b00"])
  ).json();
  expect(result.failures).toEqual([]);
  expect(result.events.map((x: { phase: string }) => x.phase)).toEqual([
    "Done",
    "Unknown",
    "Pending",
    "Queued",
    "Queued",
  ]);
});
