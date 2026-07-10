import { describe, expect, it } from "vitest";
import { hasSessionPrincipalChanged } from "./sessionPrincipal";

describe("mobile session principal changes", () => {
  it("clears active work only when the signed-in principal changes", () => {
    expect(
      hasSessionPrincipalChanged("user-a", { user: { id: "user-a" } }),
    ).toBe(false);
    expect(
      hasSessionPrincipalChanged("user-a", { user: { id: "user-b" } }),
    ).toBe(true);
    expect(hasSessionPrincipalChanged("user-a", null)).toBe(true);
    expect(hasSessionPrincipalChanged(null, { user: { id: "user-a" } })).toBe(
      true,
    );
  });
});
