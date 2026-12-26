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
    ).toHaveCount(0);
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
    await page.locator("summary").first().click();
    await expect(page.getByText(/Decoded bytes match/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(network).toEqual([]);
    expect((await request.post("/api/lab")).status()).toBe(403);
    expect((await request.get("/api/events")).status()).toBe(503);
  });
