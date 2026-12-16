import { describe, expect, it } from "vitest";
import { readConfig } from "./config";
import { formatPeriod, formatPriceLine } from "./format";

describe("readConfig", () => {
  it("lists every missing value", () => {
    const r = readConfig({});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.map((p) => p.name)).toEqual(["VITE_RC_EXTERNAL_API_KEY", "VITE_DODO_CHECKOUT_URL"]);
  });

  it("rejects secret keys and non-https URLs", () => {
    const r = readConfig({ VITE_RC_EXTERNAL_API_KEY: "sk_abc", VITE_DODO_CHECKOUT_URL: "http://evil.example" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems).toHaveLength(2);
  });

  it("requires an External (ext_) key, so a Web Billing key cannot skip Dodo", () => {
    const r = readConfig({ VITE_RC_EXTERNAL_API_KEY: "rcb_abc", VITE_DODO_CHECKOUT_URL: "https://x.example/c" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.map((p) => p.name)).toEqual(["VITE_RC_EXTERNAL_API_KEY"]);
  });

  it("accepts https and localhost, defaults the entitlement to pro", () => {
    for (const url of ["https://integrations.dodopayments.tech/revenuecat/checkout/x", "http://localhost:8787/c"]) {
      const r = readConfig({ VITE_RC_EXTERNAL_API_KEY: "ext_abc", VITE_DODO_CHECKOUT_URL: url });
      expect(r).toEqual({ ok: true, config: { rcApiKey: "ext_abc", checkoutUrl: url, entitlementId: "pro" } });
    }
  });
});

describe("formatPeriod", () => {
  it("formats ISO durations", () => {
    expect(formatPeriod("P1M")).toBe("month");
    expect(formatPeriod("P3M")).toBe("3 months");
    expect(formatPeriod("P1Y")).toBe("year");
    expect(formatPeriod(null)).toBeNull();
    expect(formatPeriod("bogus")).toBeNull();
    expect(formatPriceLine("$5.00", null)).toBe("$5.00 one-time");
    expect(formatPriceLine("$5.00", "P1W")).toBe("$5.00 / week");
  });
});
