import { expect, type Frame, type Locator, type Page, test } from "@playwright/test";

/**
 * End-to-end tests against a deployed demo (plan 7a.6). Skipped unless DEMO_URL is set:
 *   DEMO_URL=https://revenuecat-demo.dodopayments.tech npm run e2e
 */
const DEMO_URL = process.env["DEMO_URL"];
const ENTITLEMENT_ID = process.env["RC_ENTITLEMENT_ID"] ?? "pro";
const BUYER_EMAIL = process.env["E2E_BUYER_EMAIL"] ?? "rc-demo-e2e@example.com";

const CARD_OK = "4242424242424242";
const CARD_DECLINED = "4000000000000002";

test.skip(!DEMO_URL, "Set DEMO_URL to run the end-to-end suite against a deployed demo.");

const demoOrigin = DEMO_URL ? new URL(DEMO_URL).origin : "";

function isRevenueCatRequest(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "revenuecat.com" || host.endsWith(".revenuecat.com");
}

/** Opens the paywall with a fresh anonymous user and returns its ID. */
async function openPaywall(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByTestId("package").first()).toBeVisible({ timeout: 30_000 });
  return (await page.getByTestId("app-user-id").textContent()) ?? "";
}

function packageOfType(page: Page, kind: "subscription" | "one-time"): Locator {
  const all = page.getByTestId("package");
  return kind === "subscription"
    ? all.and(page.locator('[data-product-type="subscription"]'))
    : all.and(page.locator(':not([data-product-type="subscription"])'));
}

async function startCheckout(page: Page, pkg: Locator): Promise<void> {
  await pkg.first().getByRole("button", { name: "Buy" }).click();
  await page.waitForURL((url) => url.origin !== demoOrigin, { timeout: 30_000 });
}

/** Finds a field in the page or in any payment iframe. */
async function findField(page: Page, placeholder: RegExp): Promise<Locator | null> {
  const frames: (Page | Frame)[] = [page, ...page.frames()];
  for (const frame of frames) {
    const field = frame.getByPlaceholder(placeholder).first();
    if ((await field.count()) > 0 && (await field.isVisible())) return field;
  }
  return null;
}

async function fillIfPresent(page: Page, placeholder: RegExp, value: string): Promise<void> {
  const field = await findField(page, placeholder);
  if (field !== null) await field.fill(value);
}

async function payWithCard(page: Page, card: string): Promise<void> {
  await expect
    .poll(async () => (await findField(page, /1234 1234 1234 1234|card number/i)) !== null, { timeout: 60_000 })
    .toBe(true);
  const email = page.locator('input[name="email"]');
  if ((await email.count()) > 0 && (await email.first().inputValue()) === "") await email.first().fill(BUYER_EMAIL);
  const name = page.locator('input[name="fullName"]');
  if ((await name.count()) > 0) await name.first().fill("RC Demo E2E");
  const zip = page.locator('input[name="zipCode"]');
  if ((await zip.count()) > 0 && (await zip.first().isVisible())) await zip.first().fill("94103");
  await fillIfPresent(page, /1234 1234 1234 1234|card number/i, card);
  await fillIfPresent(page, /MM ?\/ ?YY/i, "12 / 34");
  await fillIfPresent(page, /CVC/i, "123");
  await fillIfPresent(page, /name on card/i, "RC Demo E2E");
  await page.getByTestId("host-pay-button").click();
}

async function expectNoLeaks(page: Page): Promise<void> {
  const text = (await page.locator("body").innerText()).toLowerCase();
  expect(text).not.toContain(BUYER_EMAIL.toLowerCase());
  expect(text).not.toMatch(/license[_ ]?key/);
}

async function expectUnlockedOnPaywall(page: Page): Promise<void> {
  await expect(async () => {
    await page.goto("/");
    await expect(page.getByTestId("entitlement-state")).toContainText("Unlocked", { timeout: 10_000 });
  }).toPass({ timeout: 90_000, intervals: [5_000] });
}

for (const kind of ["subscription", "one-time"] as const) {
  test(`buy a ${kind} with 4242: purchase confirmed and entitlement active`, async ({ page }) => {
    await openPaywall(page);
    const pkg = packageOfType(page, kind);
    test.skip((await pkg.count()) === 0, `The current offering has no ${kind} package.`);
    await startCheckout(page, pkg);
    await payWithCard(page, CARD_OK);
    await page.waitForURL(`${demoOrigin}/return**`, { timeout: 90_000 });
    await expect(page.getByRole("heading", { name: "Purchase confirmed" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("active-entitlements")).toContainText(ENTITLEMENT_ID);
    await expectNoLeaks(page);
    await expectUnlockedOnPaywall(page);
  });
}

test("cancel on the Dodo checkout: Checkout cancelled, RevenueCat not called", async ({ page }) => {
  await openPaywall(page);
  await startCheckout(page, page.getByTestId("package"));
  const rcCallsAfterReturn: string[] = [];
  page.on("request", (req) => {
    if (page.url().startsWith(`${demoOrigin}/return`) && isRevenueCatRequest(req.url())) rcCallsAfterReturn.push(req.url());
  });
  await page.getByRole("button", { name: /^(cancel|close checkout)$/i }).first().click();
  await page.waitForURL(`${demoOrigin}/return**`, { timeout: 60_000 });
  expect(new URL(page.url()).searchParams.get("checkout_outcome")).toBe("cancelled");
  await expect(page.getByRole("heading", { name: "Checkout cancelled" })).toBeVisible();
  await page.waitForTimeout(3_000);
  expect(rcCallsAfterReturn).toEqual([]);
});

test("declined card 4000…0002: failed is shown and the purchase is not completed", async ({ page }) => {
  await openPaywall(page);
  await startCheckout(page, page.getByTestId("package"));
  await payWithCard(page, CARD_DECLINED);
  await page.waitForURL(`${demoOrigin}/return**`, { timeout: 90_000 });
  expect(new URL(page.url()).searchParams.get("checkout_outcome")).toBe("failed");
  await expect(page.getByText("Payment failed")).toBeVisible();
  const returnPage = page.getByTestId("return-page");
  await expect(returnPage).not.toHaveAttribute("data-phase", "verifying", { timeout: 30_000 });
  await expect(returnPage).not.toHaveAttribute("data-phase", "completed");
  await expect(page.getByRole("heading", { name: "Purchase confirmed" })).toHaveCount(0);
});

test("close the tab after paying, reopen the paywall: entitlement active", async ({ context }) => {
  const page = await context.newPage();
  await openPaywall(page);
  await startCheckout(page, page.getByTestId("package"));
  // Never let the return page load, so only the webhook path can unlock the purchase.
  await context.route(`${demoOrigin}/return**`, (route) => route.abort());
  await payWithCard(page, CARD_OK);
  await page.waitForEvent("requestfailed", { predicate: (r) => r.url().startsWith(`${demoOrigin}/return`), timeout: 90_000 });
  await page.close();
  await context.unroute(`${demoOrigin}/return**`);

  const reopened = await context.newPage();
  await expectUnlockedOnPaywall(reopened);
});

test("the return page never shows email, license key or other query values", async ({ page }) => {
  const leaks = ["leak-e2e@example.com", "LK-SECRET-0001", "pay_e2e_leak", "succeeded"];
  const url = new URL("/return", demoOrigin);
  url.searchParams.set("checkout_token", "e2e_not_a_real_token");
  url.searchParams.set("checkout_outcome", "success");
  url.searchParams.set("email", leaks[0] ?? "");
  url.searchParams.set("license_key", leaks[1] ?? "");
  url.searchParams.set("payment_id", leaks[2] ?? "");
  url.searchParams.set("status", leaks[3] ?? "");
  await page.goto(url.toString());
  await expect(page.getByTestId("return-page")).toBeVisible();
  const html = await page.content();
  const text = await page.locator("body").innerText();
  for (const value of leaks) {
    expect(text).not.toContain(value);
    expect(html).not.toContain(value);
  }
  await expect(page.getByRole("heading", { name: "Purchase confirmed" })).toHaveCount(0);
});
