import { describe, expect, it } from "vitest";
import {
  initialReturnState,
  PENDING_MAX_DURATION_MS,
  PENDING_RETRY_INTERVAL_MS,
  parseReturnParams,
  RESUME_WAIT_TIMEOUT_MS,
  type ReturnState,
  returnReducer,
  shouldCallResume,
} from "./returnState";

const T0 = 1_000_000;

function start(search: string, now = T0): ReturnState {
  return initialReturnState(parseReturnParams(search), now);
}

describe("parseReturnParams", () => {
  it("reads checkout_token and checkout_outcome", () => {
    expect(parseReturnParams("?checkout_token=tok_1&checkout_outcome=success")).toEqual({
      checkoutToken: "tok_1",
      reportedOutcome: "success",
    });
  });

  it("normalises case and whitespace of the outcome", () => {
    expect(parseReturnParams("?checkout_token=t&checkout_outcome=%20CANCELLED%20").reportedOutcome).toBe("cancelled");
  });

  it("drops unknown outcomes and empty or oversized tokens", () => {
    expect(parseReturnParams("?checkout_outcome=paid")).toEqual({ checkoutToken: null, reportedOutcome: null });
    expect(parseReturnParams("?checkout_token=").checkoutToken).toBeNull();
    expect(parseReturnParams(`?checkout_token=${"a".repeat(600)}`).checkoutToken).toBeNull();
  });

  it("ignores every other parameter (email, license key, payment id)", () => {
    const parsed = parseReturnParams(
      "?checkout_token=t&checkout_outcome=success&email=a%40b.com&license_key=LK-123&payment_id=pay_1&status=succeeded",
    );
    expect(Object.keys(parsed).sort()).toEqual(["checkoutToken", "reportedOutcome"]);
    expect(JSON.stringify(parsed)).not.toMatch(/a@b\.com|LK-123|pay_1|succeeded/);
  });
});

describe("initialReturnState", () => {
  it("cancelled makes no SDK call, even with a token", () => {
    const s = start("?checkout_token=t&checkout_outcome=cancelled");
    expect(s.phase).toEqual({ kind: "cancelled" });
    expect(shouldCallResume(s)).toBe(false);
  });

  it("missing token makes no SDK call", () => {
    const s = start("?checkout_outcome=success");
    expect(s.phase.kind).toBe("missing_token");
    expect(shouldCallResume(s)).toBe(false);
  });

  it("success, failed and absent outcomes all verify with RevenueCat", () => {
    for (const q of ["?checkout_token=t&checkout_outcome=success", "?checkout_token=t&checkout_outcome=failed", "?checkout_token=t"]) {
      const s = start(q);
      expect(s.phase).toEqual({ kind: "verifying", attempt: 1 });
      expect(shouldCallResume(s)).toBe(true);
    }
  });
});

describe("returnReducer", () => {
  it("completed shows active entitlements", () => {
    const s = returnReducer(start("?checkout_token=t&checkout_outcome=success"), {
      type: "resolved",
      result: { status: "completed", activeEntitlements: ["pro"] },
      now: T0 + 1,
    });
    expect(s.phase).toEqual({ kind: "completed", activeEntitlements: ["pro"] });
  });

  it("never trusts checkout_outcome=success alone: failed/expired stay locked", () => {
    const base = start("?checkout_token=t&checkout_outcome=success");
    expect(returnReducer(base, { type: "resolved", result: { status: "failed", message: "nope" }, now: T0 }).phase).toEqual({
      kind: "failed",
      message: "nope",
    });
    expect(returnReducer(base, { type: "resolved", result: { status: "expired" }, now: T0 }).phase).toEqual({ kind: "expired" });
  });

  it("pending retries until the 2 minute window ends, then stops", () => {
    let s = start("?checkout_token=t");
    let now = T0;
    let calls = 0;
    while (s.phase.kind === "verifying") {
      calls += 1;
      now += 1_000; // the resume call itself takes some time
      s = returnReducer(s, { type: "resolved", result: { status: "pending" }, now });
      if (s.phase.kind === "pending") {
        now += PENDING_RETRY_INTERVAL_MS;
        s = returnReducer(s, { type: "retry" });
      }
    }
    expect(s.phase.kind).toBe("pending_timeout");
    // The last retry starts inside the window; its own resume call may finish just after it.
    expect(now - T0).toBeLessThanOrEqual(PENDING_MAX_DURATION_MS + RESUME_WAIT_TIMEOUT_MS);
    expect(now - T0).toBeGreaterThan(PENDING_MAX_DURATION_MS - PENDING_RETRY_INTERVAL_MS - 1_000);
    expect(calls).toBeGreaterThan(10);
    expect(shouldCallResume(s)).toBe(false);
  });

  it("retry increments the attempt", () => {
    let s = returnReducer(start("?checkout_token=t"), { type: "resolved", result: { status: "pending" }, now: T0 });
    expect(s.phase).toEqual({ kind: "pending", attempt: 1 });
    s = returnReducer(s, { type: "retry" });
    expect(s.phase).toEqual({ kind: "verifying", attempt: 2 });
  });

  it("a reported failure calls resume once and does not auto-retry", () => {
    const s = returnReducer(start("?checkout_token=t&checkout_outcome=failed"), {
      type: "resolved",
      result: { status: "pending" },
      now: T0 + 10,
    });
    expect(s.phase.kind).toBe("pending_timeout");
  });

  it("a reported failure can still be completed by RevenueCat", () => {
    const s = returnReducer(start("?checkout_token=t&checkout_outcome=failed"), {
      type: "resolved",
      result: { status: "completed", activeEntitlements: [] },
      now: T0,
    });
    expect(s.phase.kind).toBe("completed");
  });

  it("check_again restarts the window after a timeout or error", () => {
    const timedOut: ReturnState = { ...start("?checkout_token=t"), phase: { kind: "pending_timeout" } };
    const later = T0 + 500_000;
    const s = returnReducer(timedOut, { type: "check_again", now: later });
    expect(s.phase).toEqual({ kind: "verifying", attempt: 1 });
    expect(s.windowStartedAt).toBe(later);

    const errored = returnReducer(start("?checkout_token=t"), { type: "threw", message: "network" });
    expect(errored.phase).toEqual({ kind: "error", message: "network" });
    expect(returnReducer(errored, { type: "check_again", now: later }).phase.kind).toBe("verifying");
  });

  it("ignores events that do not fit the current phase", () => {
    const cancelled = start("?checkout_token=t&checkout_outcome=cancelled");
    expect(returnReducer(cancelled, { type: "resolved", result: { status: "completed", activeEntitlements: ["pro"] }, now: T0 })).toBe(cancelled);
    expect(returnReducer(cancelled, { type: "check_again", now: T0 })).toBe(cancelled);
    const verifying = start("?checkout_token=t");
    expect(returnReducer(verifying, { type: "retry" })).toBe(verifying);
  });
});
