import { describe, expect, it } from "vitest";
import { accountNameFromMetadata, accountNameMetadata } from "./account-name";

describe("one account, one name in all three apps (Survey #2197)", () => {
  it("shows the name Survey or Plot saved, over an older Walkthru one", () => {
    expect(
      accountNameFromMetadata({ first_name: "Olive", last_name: "Probe", full_name: "Olive Probe", display_name: "olive" }),
    ).toBe("Olive Probe");
  });

  it("shows a Google account's name, then Walkthru's own, then nothing", () => {
    expect(accountNameFromMetadata({ full_name: "Olive Owner" })).toBe("Olive Owner");
    expect(accountNameFromMetadata({ name: "Olive Owner" })).toBe("Olive Owner");
    expect(accountNameFromMetadata({ display_name: "Site guest" })).toBe("Site guest");
    expect(accountNameFromMetadata({})).toBeNull();
    expect(accountNameFromMetadata(null)).toBeNull();
  });

  it("saves a name where Survey and Plot read it, and reads back the same", () => {
    const saved = accountNameMetadata("Ana de la Cruz");
    expect(saved).toEqual({
      display_name: "Ana de la Cruz",
      first_name: "Ana",
      last_name: "de la Cruz",
      full_name: "Ana de la Cruz",
    });
    expect(accountNameFromMetadata(saved)).toBe("Ana de la Cruz");
  });
});
