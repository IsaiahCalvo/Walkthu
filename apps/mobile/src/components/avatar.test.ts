import { describe, expect, it } from "vitest";
import { USER_FILLS, accountDisplayName, accountInitials, hashUserId, presenceInitials, userColorFill } from "./avatar";

describe("one person, one pastel, as Survey (SH-07)", () => {
  it("hashes like Survey's hashUserId and always picks one of the eight pastels", () => {
    // The same fills Survey's userColorFill gives for these ids (checked against Survey's code).
    expect(userColorFill("a")).toBe("#9dd2ba");
    expect(userColorFill("b")).toBe("#b6cda1");
    expect(userColorFill("user-1")).toBe("#91d1d5");
    expect(userColorFill("3f1c9a2e-0000-4000-8000-000000000001")).toBe("#ebb3ba");
    expect(hashUserId("")).toBe(hashUserId(undefined));
    const ids = ["a", "b", "user-1", "3f1c9a2e-0000-4000-8000-000000000001"];
    for (const id of ids) {
      expect(USER_FILLS).toContain(userColorFill(id));
      expect(userColorFill(id)).toBe(userColorFill(id));
    }
    expect(new Set(Array.from({ length: 64 }, (_, i) => userColorFill(`id-${i}`))).size).toBeGreaterThan(4);
  });

  it("makes Survey's initials: an email splits on dots, a name gives first and last", () => {
    expect(presenceInitials("isaiah.calvo@example.com")).toBe("IC");
    expect(presenceInitials("Mary Ann Evans")).toBe("ME");
    expect(presenceInitials("QA Test (agents)")).toBe("QA");
    expect(presenceInitials("prince")).toBe("PR");
    expect(presenceInitials("")).toBe("?");
    expect(accountInitials("", "j_doe@example.com")).toBe("JD");
    expect(accountInitials("Ada Lovelace", "x@example.com")).toBe("AL");
  });

  it("names the account by its name, else the email's first part", () => {
    expect(accountDisplayName("Ada Lovelace", "ada@example.com")).toBe("Ada Lovelace");
    expect(accountDisplayName(" ", "ada@example.com")).toBe("ada");
  });
});
