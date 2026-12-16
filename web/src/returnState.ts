/**
 * Pure state machine for the /return page. No SDK or DOM access, so it is unit tested.
 *
 * Rule (S8): `checkout_outcome` is a hint for display only. Nothing is unlocked
 * unless resumeExternalPurchase reports `completed`.
 */

export const RESUME_WAIT_TIMEOUT_MS = 15_000;
export const PENDING_RETRY_INTERVAL_MS = 5_000;
export const PENDING_MAX_DURATION_MS = 120_000;

export type ReportedOutcome = "success" | "cancelled" | "failed";

export interface ReturnParams {
  readonly checkoutToken: string | null;
  readonly reportedOutcome: ReportedOutcome | null;
}

const OUTCOMES: readonly ReportedOutcome[] = ["success", "cancelled", "failed"];
const MAX_TOKEN_LENGTH = 512;

function isReportedOutcome(value: string): value is ReportedOutcome {
  return (OUTCOMES as readonly string[]).includes(value);
}

/** Reads only `checkout_token` and `checkout_outcome`. Every other parameter is ignored. */
export function parseReturnParams(search: string): ReturnParams {
  const params = new URLSearchParams(search);
  const token = params.get("checkout_token")?.trim() ?? "";
  const outcome = params.get("checkout_outcome")?.trim().toLowerCase() ?? "";
  return {
    checkoutToken: token !== "" && token.length <= MAX_TOKEN_LENGTH ? token : null,
    reportedOutcome: isReportedOutcome(outcome) ? outcome : null,
  };
}

/** SDK result, reduced to what the page needs. */
export type ResumeResult =
  | { readonly status: "completed"; readonly activeEntitlements: readonly string[] }
  | { readonly status: "pending" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "expired" };

export type Phase =
  | { readonly kind: "missing_token" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "verifying"; readonly attempt: number }
  | { readonly kind: "pending"; readonly attempt: number }
  /** Still pending after the retry window (or after one call for a reported failure). */
  | { readonly kind: "pending_timeout" }
  | { readonly kind: "completed"; readonly activeEntitlements: readonly string[] }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "expired" }
  | { readonly kind: "error"; readonly message: string };

export interface ReturnState {
  readonly params: ReturnParams;
  /** Start of the current pending window, in ms. */
  readonly windowStartedAt: number;
  readonly phase: Phase;
}

export type ReturnEvent =
  | { readonly type: "resolved"; readonly result: ResumeResult; readonly now: number }
  | { readonly type: "threw"; readonly message: string }
  | { readonly type: "retry" }
  | { readonly type: "check_again"; readonly now: number };

export function initialReturnState(params: ReturnParams, now: number): ReturnState {
  if (params.reportedOutcome === "cancelled") {
    return { params, windowStartedAt: now, phase: { kind: "cancelled" } };
  }
  if (params.checkoutToken === null) {
    return { params, windowStartedAt: now, phase: { kind: "missing_token" } };
  }
  return { params, windowStartedAt: now, phase: { kind: "verifying", attempt: 1 } };
}

function onResolved(state: ReturnState, attempt: number, result: ResumeResult, now: number): ReturnState {
  switch (result.status) {
    case "completed":
      return { ...state, phase: { kind: "completed", activeEntitlements: result.activeEntitlements } };
    case "failed":
      return { ...state, phase: { kind: "failed", message: result.message } };
    case "expired":
      return { ...state, phase: { kind: "expired" } };
    case "pending": {
      // A reported failure gets exactly one call; no automatic retries.
      if (state.params.reportedOutcome === "failed") return { ...state, phase: { kind: "pending_timeout" } };
      const nextAttemptAt = now + PENDING_RETRY_INTERVAL_MS;
      if (nextAttemptAt - state.windowStartedAt > PENDING_MAX_DURATION_MS) {
        return { ...state, phase: { kind: "pending_timeout" } };
      }
      return { ...state, phase: { kind: "pending", attempt } };
    }
  }
}

export function returnReducer(state: ReturnState, event: ReturnEvent): ReturnState {
  const { phase } = state;
  switch (event.type) {
    case "resolved":
      return phase.kind === "verifying" ? onResolved(state, phase.attempt, event.result, event.now) : state;
    case "threw":
      return phase.kind === "verifying" ? { ...state, phase: { kind: "error", message: event.message } } : state;
    case "retry":
      return phase.kind === "pending" ? { ...state, phase: { kind: "verifying", attempt: phase.attempt + 1 } } : state;
    case "check_again":
      if (state.params.checkoutToken === null) return state;
      if (phase.kind === "pending_timeout" || phase.kind === "error") {
        return { ...state, windowStartedAt: event.now, phase: { kind: "verifying", attempt: 1 } };
      }
      return state;
  }
}

/** True when the page should call resumeExternalPurchase now. */
export function shouldCallResume(state: ReturnState): boolean {
  return state.phase.kind === "verifying";
}
