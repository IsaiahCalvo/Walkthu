// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  readHadIncomingShares,
  rememberIncomingShares,
  showIncomingShares,
} from "./incoming-shares-hint";

describe("Shared with me loading rows", () => {
  afterEach(() => window.localStorage.clear());

  it("shows no loading rows on an account that had no shares last time", () => {
    expect(readHadIncomingShares()).toBe(false);
    expect(showIncomingShares(0, true, false)).toBe(false);
  });

  it("shows loading rows when the last load found shares", () => {
    rememberIncomingShares(2);
    expect(readHadIncomingShares()).toBe(true);
    expect(showIncomingShares(0, true, true)).toBe(true);
  });

  it("always shows shares that arrived, and forgets once none are left", () => {
    expect(showIncomingShares(1, false, false)).toBe(true);
    rememberIncomingShares(1);
    rememberIncomingShares(0);
    expect(readHadIncomingShares()).toBe(false);
    expect(showIncomingShares(0, false, true)).toBe(false);
  });
});
