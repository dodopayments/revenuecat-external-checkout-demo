import type { ExternalPurchaseOutcome } from "@revenuecat/purchases-js";
import { useEffect, useReducer, useRef } from "react";
import type { DemoConfig } from "./config";
import { errorMessage, getPurchases } from "./purchases";
import {
  initialReturnState,
  PENDING_RETRY_INTERVAL_MS,
  parseReturnParams,
  RESUME_WAIT_TIMEOUT_MS,
  type ResumeResult,
  returnReducer,
} from "./returnState";
import { getOrCreateAppUserId } from "./user";

function toResumeResult(outcome: ExternalPurchaseOutcome): ResumeResult {
  switch (outcome.status) {
    case "completed":
      return {
        status: "completed",
        activeEntitlements: Object.keys(outcome.purchaseResult.customerInfo.entitlements.active),
      };
    case "pending":
      return { status: "pending" };
    case "failed":
      return { status: "failed", message: errorMessage(outcome.error) };
    case "expired":
      return { status: "expired" };
  }
}

const OUTCOME_LABEL = { success: "success", cancelled: "cancelled", failed: "failed" } as const;

export function ReturnPage({ config, search }: { readonly config: DemoConfig; readonly search: string }) {
  const [state, dispatch] = useReducer(returnReducer, search, (s) => initialReturnState(parseReturnParams(s), Date.now()));
  const started = useRef<string | null>(null);
  const { phase, params } = state;

  // Call resumeExternalPurchase once per verifying attempt (guards against StrictMode double effects).
  useEffect(() => {
    if (phase.kind !== "verifying" || params.checkoutToken === null) return;
    const key = `${state.windowStartedAt}:${phase.attempt}`;
    if (started.current === key) return;
    started.current = key;
    const checkoutToken = params.checkoutToken;
    void (async () => {
      try {
        const purchases = getPurchases(config, getOrCreateAppUserId());
        const outcome = await purchases.resumeExternalPurchase({ checkoutToken, waitTimeoutMs: RESUME_WAIT_TIMEOUT_MS });
        dispatch({ type: "resolved", result: toResumeResult(outcome), now: Date.now() });
      } catch (error) {
        dispatch({ type: "threw", message: errorMessage(error) });
      }
    })();
  }, [config, phase, params.checkoutToken, state.windowStartedAt]);

  useEffect(() => {
    if (phase.kind !== "pending") return;
    const timer = window.setTimeout(() => dispatch({ type: "retry" }), PENDING_RETRY_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const backToPlans = (
    <a className="button" href="/">
      Back to plans
    </a>
  );
  const checkAgain = (
    <button type="button" onClick={() => dispatch({ type: "check_again", now: Date.now() })}>
      Check again
    </button>
  );

  return (
    <section className="card" data-testid="return-page" data-phase={phase.kind}>
      {params.reportedOutcome !== null && (
        <p className="muted small" data-testid="reported-outcome">
          Checkout reported: <code>{OUTCOME_LABEL[params.reportedOutcome]}</code> (not trusted until RevenueCat confirms)
        </p>
      )}
      {params.reportedOutcome === "failed" && phase.kind !== "completed" && (
        <p className="notice error" role="alert">
          Payment failed
        </p>
      )}

      {phase.kind === "cancelled" && <h1>Checkout cancelled</h1>}
      {phase.kind === "missing_token" && (
        <>
          <h1>Nothing to verify</h1>
          <p className="muted">This page needs a checkout token from the checkout redirect.</p>
        </>
      )}
      {(phase.kind === "verifying" || phase.kind === "pending") && (
        <>
          <h1>Waiting for confirmation</h1>
          <p className="muted" aria-live="polite">
            Checking with RevenueCat (attempt {phase.attempt})…
          </p>
        </>
      )}
      {phase.kind === "pending_timeout" && (
        <>
          <h1>{params.reportedOutcome === "failed" ? "Purchase not confirmed" : "Still waiting for confirmation"}</h1>
          <p className="muted">RevenueCat has not confirmed this purchase yet.</p>
          {checkAgain}
        </>
      )}
      {phase.kind === "completed" && (
        <>
          <h1>Purchase confirmed</h1>
          <h2>Active entitlements</h2>
          {phase.activeEntitlements.length === 0 ? (
            <p className="muted">None</p>
          ) : (
            <ul className="entitlements" data-testid="active-entitlements">
              {phase.activeEntitlements.map((id) => (
                <li key={id}>
                  <code>{id}</code>
                  {id === config.entitlementId ? " (Unlocked)" : ""}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {phase.kind === "failed" && (
        <>
          <h1>Purchase failed</h1>
          <p className="notice error">{phase.message}</p>
        </>
      )}
      {phase.kind === "expired" && <h1>Checkout expired</h1>}
      {phase.kind === "error" && (
        <>
          <h1>Could not verify</h1>
          <p className="notice error">{phase.message}</p>
          {checkAgain}
        </>
      )}

      <div className="row" style={{ marginTop: 16 }}>
        {backToPlans}
      </div>
    </section>
  );
}
