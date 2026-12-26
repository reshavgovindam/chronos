import { test, expect } from "@playwright/test";
for (const width of [1440, 390])
  test("recorded showcase " + width, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 900 });
    const network: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/") || req.url().startsWith("https://"))
        network.push(req.url());
    });
    await page.goto("/#templates");
    await expect(page.getByText(/Public demo ·/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Connect wallet/ }),
    ).toHaveCount(1);
    await page.getByText("Membership expiry", { exact: true }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(2);
    await page.getByText(/Schedule workflow/).click();
    await expect(page.getByText("Schedule locally")).toHaveCount(0);
    await page.getByText(/Explore five recorded receipts/).click();
    await expect(page.getByText(/RECORDED GTEST/)).toBeVisible();
    await expect(page.locator(".receipt")).toHaveCount(5);
    await page.locator('nav a[href="#archive"]').click();
    await expect(page.locator("h1")).toContainText(/archive/i);
    await page.getByLabel("Phase", { exact: true }).selectOption("Done");
    await expect(page.locator(".receipt")).toHaveCount(1);
    await page.locator(".receipt summary").first().click();
    await expect(page.getByText(/Decoded bytes match/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(network).toEqual([]);
    expect((await request.post("/api/lab")).status()).toBe(403);
    expect((await request.get("/api/events")).status()).toBe(503);
  });
test("read-only extension account selection, revocation and disconnect", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const accounts = ["11", "22"].map((x, i) => ({
      address: "0x" + x.repeat(32),
      name: "ExtendedWalletName".repeat(12) + i,
    }));
    const fail = () => {
      document.body.dataset.signature = "unexpected";
      throw Error("Forbidden");
    };
    Object.assign(window, {
      injectedWeb3: {
        fixture: {
          version: "1",
          enable: async () => ({
            accounts: {
              get: async () => accounts,
              subscribe: (fn: (a: typeof accounts) => void) => {
                fn(accounts);
                window.addEventListener("switchFixture", () =>
                  fn([accounts[1]]),
                );
                return () => {};
              },
            },
            signer: { signPayload: fail, signRaw: fail },
          }),
        },
      },
    });
  });
  await page.goto("/#scheduler");
  await page.locator(".vara-toggle").click();
  await page.locator("#vara-panel .primary").click();
  const select = page.getByLabel("Vara account");
  await select.selectOption({ index: 1 });
  const first = await select.inputValue();
  const panel = page.locator("#vara-panel");
  await panel.locator("summary").click();
  for (const width of [1440, 1181, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 680 });
    expect(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            "header, #vara-panel, #vara-panel label, .vara-toggle",
          ),
        ].every(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            el.getBoundingClientRect().right <= innerWidth,
        ),
      ),
    ).toBe(true);
    expect(
      await select.evaluate((el) => el.getBoundingClientRect().width),
    ).toBeGreaterThan(200);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await page.locator(".vara-toggle").click();
  await panel.locator("summary").click();
  await page.evaluate(() => window.dispatchEvent(new Event("switchFixture")));
  await expect(select).not.toHaveValue(first);
  await expect(page.getByText(/Authorize in wallet/)).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(select).toHaveCount(0);
  expect(
    await page.evaluate(() => document.body.dataset.signature),
  ).toBeUndefined();
});
