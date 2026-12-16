import { Purchases } from "@revenuecat/purchases-js";

/**
 * The app user ID lives in localStorage because resumeExternalPurchase must run
 * with the same ID that started checkout, after a full-page redirect.
 */
const STORAGE_KEY = "rc_demo_app_user_id";
export const MAX_USER_ID_LENGTH = 100;

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function store(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage blocked (private mode): the ID lives for this page only.
  }
}

export function getOrCreateAppUserId(): string {
  const existing = readStored();
  if (existing !== null && existing.trim() !== "") return existing;
  const id = Purchases.generateRevenueCatAnonymousAppUserId();
  store(id);
  return id;
}

/** Returns an error message, or null when the ID is usable. */
export function validateOwnUserId(raw: string): string | null {
  const id = raw.trim();
  if (id === "") return "Enter a user ID.";
  if (id.length > MAX_USER_ID_LENGTH) return `Keep it under ${MAX_USER_ID_LENGTH} characters.`;
  if (id.startsWith("$RCAnonymousID:")) return "That prefix is reserved for anonymous IDs.";
  return null;
}

export function setOwnAppUserId(raw: string): string {
  const id = raw.trim();
  store(id);
  return id;
}

export function resetAppUserId(): string {
  const id = Purchases.generateRevenueCatAnonymousAppUserId();
  store(id);
  return id;
}
