import { describe, expect, it } from "vitest";
import { accountFace } from "./account-face";

describe("your picture (KAL-976)", () => {
  it("takes the first and last name's letters, or two letters of one name", () => {
    expect(accountFace({ id: "1", displayName: "Sam Q Lee", email: "s@example.com" }).initials).toBe("SL");
    expect(accountFace({ id: "1", displayName: "", email: "kalvoe-claude@example.com" }).initials).toBe("KC");
    expect(accountFace({ id: "1", displayName: "Sam", email: null }).initials).toBe("SA");
  });

  it("keeps one colour per account", () => {
    const face = (displayName: string) => accountFace({ id: "abc", displayName, email: null }).fill;
    expect(face("Sam")).toBe(face("Lee"));
  });
});
