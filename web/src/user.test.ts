import { describe, expect, it } from "vitest";
import { validateOwnUserId } from "./user";

describe("validateOwnUserId", () => {
  it("accepts normal IDs", () => {
    expect(validateOwnUserId(" user_123 ")).toBeNull();
    expect(validateOwnUserId("a@b.com")).toBeNull();
  });

  it("rejects IDs the SDK would reject", () => {
    for (const bad of ["", "   ", "a/b", "none", "NULL", "nil", "(null)", "NaN", "unknown", "undefined", "unidentified", "no_user"]) {
      expect(validateOwnUserId(bad), bad).not.toBeNull();
    }
    expect(validateOwnUserId("$RCAnonymousID:abc")).not.toBeNull();
    expect(validateOwnUserId("x".repeat(101))).not.toBeNull();
  });
});
