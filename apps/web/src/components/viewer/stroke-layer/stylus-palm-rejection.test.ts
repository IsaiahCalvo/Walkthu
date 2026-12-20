import { describe, expect, it } from "vitest";
import { createStylusPalmGuard, isPalmContact } from "./stylus-palm-rejection";

describe("stylus palm rejection", () => {
  it("rejects a contact 120 CSS pixels or more across, as Survey does, and keeps a fingertip", () => {
    expect(isPalmContact({ width: 120, height: 2 })).toBe(true);
    expect(isPalmContact({ width: 2, height: 160 })).toBe(true);
    expect(isPalmContact({ width: 119, height: 119 })).toBe(false);
    // An iPhone fingertip as WebKit reports it (KAL-959).
    expect(isPalmContact({ width: 44, height: 44 })).toBe(false);
    expect(isPalmContact({})).toBe(false);
  });

  it("allows a finger again 350 ms after the last pen lifts", () => {
    let time = 0;
    const guard = createStylusPalmGuard(() => time);
    expect(guard.rejectsTouch({})).toBe(false);
    guard.penDown(1);
    guard.penDown(2);
    guard.penEnd(1);
    time = 1000;
    expect(guard.rejectsTouch({})).toBe(true);
    guard.penEnd(2);
    time += 349;
    expect(guard.rejectsTouch({})).toBe(true);
    time += 1;
    expect(guard.rejectsTouch({})).toBe(false);
  });

  it("clears stale pen contacts after a blur and ignores unrelated pointer endings", () => {
    let time = 0;
    const guard = createStylusPalmGuard(() => time);
    guard.penDown(1);
    guard.reset();
    expect(guard.rejectsTouch({})).toBe(true);
    time += 349;
    guard.penEnd(5);
    time += 1;
    expect(guard.rejectsTouch({})).toBe(false);
  });
});
