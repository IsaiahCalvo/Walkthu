import { describe, expect, it } from "vitest";
import { DAMAGED_PDF, LOCKED_PDF, NOT_A_PDF, unreadablePdfReason } from "./plan-file-words";

const named = (name: string) => Object.assign(new Error("x"), { name });

describe("why a PDF can't be added", () => {
  it("says it needs a password, is damaged, or is no PDF at all", async () => {
    const pdf = new Blob(["%PDF-1.7 cut off"]);
    expect(await unreadablePdfReason(pdf, named("PasswordException"))).toBe(LOCKED_PDF);
    expect(await unreadablePdfReason(pdf, named("InvalidPDFException"))).toBe(DAMAGED_PDF);
    expect(await unreadablePdfReason(new Blob(["just text"]), named("InvalidPDFException"))).toBe(NOT_A_PDF);
  });

  it("does not blame the file when the reader itself could not load", async () => {
    expect(await unreadablePdfReason(new Blob(["%PDF-1.7"]), new Error("Failed to fetch"))).toMatch(/Try the file again/);
  });
});
