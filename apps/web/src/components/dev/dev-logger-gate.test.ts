import { describe, expect, it } from "vitest";
import { isDevLoggerEnabled } from "./dev-logger-gate";

describe("isDevLoggerEnabled", () => {
  it("requires an explicit opt-in flag", () => {
    expect(isDevLoggerEnabled(undefined)).toBe(false);
    expect(isDevLoggerEnabled("0")).toBe(false);
    expect(isDevLoggerEnabled("1")).toBe(true);
    expect(isDevLoggerEnabled("true")).toBe(true);
    expect(isDevLoggerEnabled("TRUE")).toBe(true);
  });
});
