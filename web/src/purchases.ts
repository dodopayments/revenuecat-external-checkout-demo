import { Purchases } from "@revenuecat/purchases-js";
import type { DemoConfig } from "./config";

let current: { readonly appUserId: string; readonly instance: Purchases } | null = null;

export function returnUrl(): string {
  return `${window.location.origin}/return`;
}

/** Configures the SDK once per app user ID. */
export function getPurchases(config: DemoConfig, appUserId: string): Purchases {
  if (current !== null && current.appUserId === appUserId) return current.instance;
  if (current !== null) current.instance.close();
  const instance = Purchases.configure({
    apiKey: config.rcApiKey,
    appUserId,
    externalCheckoutUrl: config.checkoutUrl,
    externalCheckoutReturnUrl: returnUrl(),
  });
  current = { appUserId, instance };
  return instance;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message !== "") return error.message;
  return "Unknown error";
}
