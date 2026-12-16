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
  if (existing !== null && isUsableStoredId(existing)) return existing;
  const id = Purchases.generateRevenueCatAnonymousAppUserId();
  store(id);
  return id;
}

/** Values Purchases.configure rejects as app user IDs (SDK 1.83.0, compared case-insensitively). */
const RESERVED_USER_IDS = new Set([
  "no_user",
  "null",
  "none",
  "nil",
  "(null)",
  "nan",
  "unknown",
  "undefined",
  "unidentified",
]);

/** Returns an error message, or null when the ID is usable. */
export function validateOwnUserId(raw: string): string | null {
  const id = raw.trim();
  if (id === "") return "Enter a user ID.";
  if (id.length > MAX_USER_ID_LENGTH) return `Keep it under ${MAX_USER_ID_LENGTH} characters.`;
  if (id.startsWith("$RCAnonymousID:")) return "That prefix is reserved for anonymous IDs.";
  if (id.includes("/")) return "User IDs cannot contain “/”.";
  if (RESERVED_USER_IDS.has(id.toLowerCase())) return "That value is reserved by RevenueCat.";
  return null;
}

/** A stored ID that the SDK would reject is replaced with a fresh anonymous one. */
function isUsableStoredId(id: string): boolean {
  return id.startsWith("$RCAnonymousID:") || validateOwnUserId(id) === null;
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
