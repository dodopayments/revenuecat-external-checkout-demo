/** Demo configuration. Every value here is public and ships in the browser bundle. */
export interface DemoConfig {
  readonly rcApiKey: string;
  readonly checkoutUrl: string;
  readonly entitlementId: string;
}

export interface ConfigProblem {
  readonly name: string;
  readonly reason: string;
}

export type ConfigResult =
  | { readonly ok: true; readonly config: DemoConfig }
  | { readonly ok: false; readonly problems: readonly ConfigProblem[] };

export interface RawEnv {
  readonly VITE_RC_EXTERNAL_API_KEY?: string | undefined;
  readonly VITE_DODO_CHECKOUT_URL?: string | undefined;
  readonly VITE_RC_ENTITLEMENT_ID?: string | undefined;
}

export const DEFAULT_ENTITLEMENT_ID = "pro";

function isAllowedCheckoutUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  // Local development against a test-mode endpoint.
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

/** Parses the env and lists every missing or invalid value. Pure, so it is unit tested. */
export function readConfig(env: RawEnv): ConfigResult {
  const problems: ConfigProblem[] = [];
  const rcApiKey = env.VITE_RC_EXTERNAL_API_KEY?.trim() ?? "";
  const checkoutUrl = env.VITE_DODO_CHECKOUT_URL?.trim() ?? "";
  const entitlementId = env.VITE_RC_ENTITLEMENT_ID?.trim() || DEFAULT_ENTITLEMENT_ID;

  if (rcApiKey === "") {
    problems.push({
      name: "VITE_RC_EXTERNAL_API_KEY",
      reason: "missing: the public API key of your RevenueCat External app",
    });
  } else if (rcApiKey.startsWith("sk_")) {
    problems.push({
      name: "VITE_RC_EXTERNAL_API_KEY",
      reason: "this is a secret key; use the public key of the External app instead",
    });
  } else if (!rcApiKey.startsWith("ext_")) {
    // The SDK only takes the External Checkout path for ext_ keys; other keys (e.g. rcb_) skip Dodo.
    problems.push({
      name: "VITE_RC_EXTERNAL_API_KEY",
      reason: "must be the public key of a RevenueCat External app (starts with ext_)",
    });
  }

  if (checkoutUrl === "") {
    problems.push({
      name: "VITE_DODO_CHECKOUT_URL",
      reason: "missing: the Checkout URL from the Dodo dashboard",
    });
  } else if (!isAllowedCheckoutUrl(checkoutUrl)) {
    problems.push({
      name: "VITE_DODO_CHECKOUT_URL",
      reason: "must be an https URL (http is allowed for localhost only)",
    });
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, config: { rcApiKey, checkoutUrl, entitlementId } };
}

export const config: ConfigResult = readConfig({
  VITE_RC_EXTERNAL_API_KEY: import.meta.env["VITE_RC_EXTERNAL_API_KEY"],
  VITE_DODO_CHECKOUT_URL: import.meta.env["VITE_DODO_CHECKOUT_URL"],
  VITE_RC_ENTITLEMENT_ID: import.meta.env["VITE_RC_ENTITLEMENT_ID"],
});
