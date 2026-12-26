import { test, expect } from "@playwright/test";
test("edit, rehearse, inspect", async ({ page }) => {
  await page.goto("/#studio");
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await page.getByText("Append step", { exact: false }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.locator("select").first().selectOption("5");
  await expect(page.getByText(/REHEARSAL.*Failed/)).toBeVisible();
  await page.getByText("Schedule workflow", { exact: false }).click();
  await expect(page.locator("code")).toHaveText("0x0005010302ffff");
  expect((await page.request.get("/api/events?job=128")).status()).toBe(400);
});
for (const width of [1440, 390]) {
  test("exhibition tour " + width, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("/");
    for (const name of [
      "exhibition",
      "studio",
      "scheduler",
      "observatory",
      "archive",
      "templates",
      "developers",
    ]) {
      if (name !== "exhibition") {
        await page.locator('nav a[href="#' + name + '"]').click();
        await expect(page.locator("h1")).toContainText(name, {
          ignoreCase: true,
        });
      } else {
        await page
          .locator("figure img")
          .evaluate((img: HTMLImageElement) => img.decode());
        await page.locator("input[type=range]").fill("85");
        await expect(page.locator(".piece label")).toContainText("85°");
      }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await page.screenshot({
        path:
          (process.env.VIEW_DIR || "reports/views/") +
          width +
          "-" +
          name +
          ".jpg",
        fullPage: true,
        quality: 84,
      });
      expect
        .soft(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}
test("persist edited draft and surface offline state", async ({ page }) => {
  await page.goto("/#templates");
  await page.getByText("Double increment").click();
  await page.getByLabel("Cycles").fill("5");
  await page.reload();
  await expect(page.getByLabel("Cycles")).toHaveValue("5");
  await page.route("**/api/events*", (route) => route.fulfill({ status: 503 }));
  await page.locator('nav a[href="#observatory"]').click();
  await page.getByText("Monitor live").click();
  await expect(page.getByText(/Index unavailable/)).toBeVisible();
});
test("inspect a finalized receipt and switch to archive", async ({ page }) => {
  await page.route("**/api/events*", (r) =>
    r.fulfill({
      json: {
        height: 501,
        events: [
          {
            job: 0,
            phase: "Queued",
            step: 0,
            runs: 2,
            remaining: 3,
            due: 503,
            block: 500,
            ordinal: 1,
            owner: "test",
            epoch: 1,
            retries: 0,
          },
        ],
      },
    }),
  );
  await page.goto("/#observatory");
  await page.getByText("Monitor live").click();
  await expect(page.locator("summary")).toContainText("Queued");
  await page.locator('nav a[href="#archive"]').click();
  await page.getByText("Inspect job").click();
  await expect(page.getByText(/dispatches left/)).toContainText("Due 503");
});
test("accessible artwork fallback without WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (kind: string, ...args: unknown[]) {
        return kind === "webgl2"
          ? null
          : Reflect.apply(get, this, [kind, ...args]);
      },
    });
  });
  await page.goto("/");
  await page.locator(".piece").scrollIntoViewIfNeeded();
  await expect(page.locator(".piece svg")).toBeVisible();
  await page.getByLabel("Rotate sculpture").fill("45");
  await expect(page.locator(".piece label")).toContainText("45°");
});
test("library edit history and validated JSON transfer", async ({ page }) => {
  await page.goto("/#studio");
  await page.getByRole("button", { name: "＋ Write checkpoint" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.getByText("Undo", { exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await page.getByText("Redo", { exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  const pending = page.waitForEvent("download");
  await page.getByText("Export JSON").click();
  const path = await (await pending).path();
  await page.getByText("Delete step").click();
  await page.locator("input[type=file]").setInputFiles(path);
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await page.locator("input[type=file]").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"steps":[]}'),
  });
  await expect(page.getByText(/Import failed/)).toBeVisible();
  await page.getByLabel("Block interval").fill("0");
  await expect(page.getByText(/Schedule workflow/)).toBeDisabled();
});
test("compiled Wasm scheduling and receipt search", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/#templates");
  await page.getByText("Membership expiry", { exact: true }).click();
  await page.getByText(/Schedule workflow/).click();
  await page.getByText("Schedule locally").click();
  await expect(page.locator(".jobrow")).toContainText("Queued");
  await page.locator(".jobrow").getByText("Pause", { exact: true }).click();
  await expect(page.locator(".jobrow")).toContainText("Paused");
  await page
    .getByText("Resume", { exact: true })
    .filter({ visible: true })
    .click();
  await expect(page.locator(".jobrow")).toContainText("Queued");
  await page.getByLabel("Blocks", { exact: true }).fill("12");
  await page.getByText("Advance blocks").click();
  await expect(page.locator(".jobrow")).toContainText("Done");
  await page.locator('nav a[href="#archive"]').click();
  await page.getByLabel("Event source").selectOption("local");
  await page.getByLabel("Phase", { exact: true }).selectOption("Done");
  await expect(page.locator(".receipt")).toHaveCount(1);
  await page.locator("summary").first().click();
  await expect(page.getByText(/Decoded bytes match/)).toBeVisible();
  await page.getByLabel("Search receipts").fill("no-such-hash");
  await expect(page.locator(".receipt")).toHaveCount(0);
});
test("Wasm lab funding recovery, cancellation and reload", async ({ page }) => {
  await page.goto("/#scheduler");
  await page.getByLabel(/Gas limit/).fill("20");
  await page.getByText("Schedule locally").click();
  await expect(page.locator(".jobrow")).toContainText("Unfunded");
  await page.getByLabel(/Gas limit/).fill("300");
  await page.locator(".jobrow").getByText("Resume").click();
  await expect(page.locator(".jobrow")).toContainText("Queued");
  await page.locator(".jobrow").getByText("Cancel", { exact: true }).click();
  await expect(page.locator(".jobrow")).toContainText("Cancelled");
  await page.reload();
  await expect(page.locator(".jobrow")).toContainText("Cancelled");
  await page.getByText("View local timeline").click();
  await expect(page.locator(".receipt").first()).toContainText("Cancelled");
});
test("lab rejects foreign origins and malformed runner arguments", async ({
  request,
  baseURL,
}) => {
  expect(
    (
      await request.post("/api/lab", {
        headers: { origin: "https://invalid.example" },
        data: ["1"],
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/lab", {
        headers: { origin: baseURL! },
        data: ["--help"],
      })
    ).status(),
  ).toBe(400);
});
test("indexed job actions prepare unsigned commands only", async ({ page }) => {
  await page.route("**/api/events?view=jobs", (route) =>
    route.fulfill({
      json: {
        height: 9,
        events: [{ job: 12, owner: "0xabc", phase: "Paused", remaining: 5 }],
      },
    }),
  );
  await page.goto("/#scheduler");
  await page.getByText("Load indexed jobs").click();
  await page.getByText("Prepare Resume").click();
  await expect(page.locator("footer code")).toHaveText("0x020c");
});
test("select the operator, copy a stable keyed command and disconnect", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    Object.assign(window, {
      injectedWeb3: {
        fixture: {
          version: "1",
          enable: async () => ({
            accounts: {
              get: async () =>
                ["11", "22"].map((id) => ({ address: "0x" + id.repeat(32) })),
            },
          }),
        },
      },
    });
  });
  const response = await page.goto("/#scheduler");
  expect(response?.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  await page.getByRole("button", { name: /Connect wallet/ }).click();
  const choice = page.getByLabel("Signing account");
  await expect(choice).toHaveValue("");
  await choice.selectOption({ index: 2 });
  const copy = page.getByRole("button", { name: "Copy keyed command" });
  await copy.click();
  await expect(page.getByText(/Keyed command copied/).first()).toBeVisible();
  const first = await page.evaluate(() => navigator.clipboard.readText());
  expect(first).toMatch(/^0x08[0-9a-f]{32}00/);
  await copy.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(choice).toHaveCount(0);
});
