import type { CustomerInfo, Package } from "@revenuecat/purchases-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { DemoConfig } from "./config";
import { formatPriceLine } from "./format";
import { errorMessage, getPurchases } from "./purchases";
import { getOrCreateAppUserId, resetAppUserId, setOwnAppUserId, validateOwnUserId } from "./user";

type Load =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "ready"; readonly packages: readonly Package[]; readonly customerInfo: CustomerInfo };

export function Paywall({ config }: { readonly config: DemoConfig }) {
  const [appUserId, setAppUserId] = useState<string>(getOrCreateAppUserId);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [ownId, setOwnId] = useState("");
  const [ownIdError, setOwnIdError] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);

  const refresh = useCallback(async (userId: string, signal: { cancelled: boolean }) => {
    setLoad({ kind: "loading" });
    try {
      const purchases = getPurchases(config, userId);
      const [offerings, customerInfo] = await Promise.all([purchases.getOfferings(), purchases.getCustomerInfo()]);
      if (signal.cancelled) return;
      setLoad({ kind: "ready", packages: offerings.current?.availablePackages ?? [], customerInfo });
    } catch (error) {
      if (!signal.cancelled) setLoad({ kind: "error", message: errorMessage(error) });
    }
  }, [config]);

  useEffect(() => {
    const signal = { cancelled: false };
    void refresh(appUserId, signal);
    return () => {
      signal.cancelled = true;
    };
  }, [appUserId, refresh]);

  const onUseOwnId = (event: FormEvent) => {
    event.preventDefault();
    const problem = validateOwnUserId(ownId);
    setOwnIdError(problem);
    if (problem !== null) return;
    setAppUserId(setOwnAppUserId(ownId));
    setOwnId("");
  };

  const onBuy = async (rcPackage: Package) => {
    setBuyError(null);
    setBuying(rcPackage.identifier);
    try {
      // With an External Checkout configured, the SDK redirects the page to the Dodo checkout.
      await getPurchases(config, appUserId).purchase({ rcPackage });
    } catch (error) {
      setBuyError(errorMessage(error));
      setBuying(null);
    }
  };

  const unlocked = load.kind === "ready" && config.entitlementId in load.customerInfo.entitlements.active;

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h1>Plans</h1>
          <span
            className={`badge ${unlocked ? "ok" : "muted"}`}
            data-testid="entitlement-state"
            data-entitlement={config.entitlementId}
          >
            {config.entitlementId}: {load.kind === "ready" ? (unlocked ? "Unlocked" : "Locked") : "…"}
          </span>
        </div>

        {load.kind === "loading" && <p className="muted">Loading offerings…</p>}
        {load.kind === "error" && (
          <div className="notice error" role="alert">
            <p>Could not load offerings: {load.message}</p>
            <button type="button" onClick={() => void refresh(appUserId, { cancelled: false })}>
              Retry
            </button>
          </div>
        )}
        {load.kind === "ready" && load.packages.length === 0 && (
          <p className="muted">The current offering has no packages. Add one in the RevenueCat dashboard.</p>
        )}
        {load.kind === "ready" && load.packages.length > 0 && (
          <ul className="packages">
            {load.packages.map((pkg) => {
              const product = pkg.webBillingProduct;
              return (
                <li
                  key={pkg.identifier}
                  className="package"
                  data-testid="package"
                  data-product-type={product.productType}
                  data-product-id={product.identifier}
                >
                  <div>
                    <strong>{product.title || product.displayName}</strong>
                    <div className="muted">{formatPriceLine(product.currentPrice.formattedPrice, product.normalPeriodDuration)}</div>
                  </div>
                  <button type="button" disabled={buying !== null} onClick={() => void onBuy(pkg)}>
                    {buying === pkg.identifier ? "Redirecting…" : "Buy"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {buyError !== null && (
          <p className="notice error" role="alert">
            Purchase could not start: {buyError}
          </p>
        )}
        {load.kind === "ready" && (
          <button type="button" className="link" onClick={() => void refresh(appUserId, { cancelled: false })}>
            Refresh entitlement
          </button>
        )}
      </section>

      <section className="card">
        <h2>App user</h2>
        <p>
          <code data-testid="app-user-id">{appUserId}</code>
        </p>
        <form className="row" onSubmit={onUseOwnId}>
          <label className="sr-only" htmlFor="own-id">
            Use my own user ID
          </label>
          <input
            id="own-id"
            value={ownId}
            placeholder="Use my own user ID"
            maxLength={200}
            onChange={(e) => setOwnId(e.target.value)}
          />
          <button type="submit">Use ID</button>
          <button type="button" className="secondary" onClick={() => setAppUserId(resetAppUserId())}>
            Reset
          </button>
        </form>
        {ownIdError !== null && <p className="error-text">{ownIdError}</p>}
        <p className="muted small">
          Kept in localStorage so the return page can verify the purchase with the same user.
        </p>
      </section>
    </>
  );
}
