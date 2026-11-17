import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, passwordMeetsRules, passwordRules } from "./password-rules";

const unmet = (password: string, personal = {}) =>
  passwordRules(password, personal).filter((rule) => !rule.met).map((rule) => rule.id);

describe("suite password rules (Survey's authFlow.passwordRequirements)", () => {
  it("asks for 12 characters with a capital, a small letter, a number and a symbol", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(unmet("")).toEqual(["length", "upper", "lower", "number", "special", "nospace", "nopersonal"]);
    expect(unmet("long-enough-1")).toEqual(["upper"]);
    expect(unmet("Tidy-Ladder-4")).toEqual([]);
    expect(unmet("Tidy-Lad-4!")).toEqual(["length"]);
  });

  it("refuses spaces, and the email's name or any word of the person's name", () => {
    expect(unmet("Tidy Ladder 42!")).toEqual(["nospace"]);
    expect(unmet("Person-Ladder-42!", { email: "person@example.com" })).toEqual(["nopersonal"]);
    expect(unmet("Reyes-Ladder-42!", { name: "Jordan Reyes" })).toEqual(["nopersonal"]);
    // Short name bits (under 3 letters) don't count.
    expect(passwordMeetsRules("Al-Tidy-Ladder-42!", { name: "Al Wu" })).toBe(true);
  });
});
