import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(fileURLToPath(new URL("./device-try.tsx", import.meta.url)), "utf8");

// Sweep, Dec 2: the "Nodes need an account" note on /try was pinned at left
// 50%, so on a 390px phone it got half the width, wrapped a word a line and
// covered the pinned tools bar.
describe("Try page account note", () => {
  it("uses the shared toast spot and look", () => {
    const note = source.slice(source.indexOf("{notice ? ("), source.indexOf(") : null}", source.indexOf("{notice ? (")));
    expect(note).toContain("className={TOAST_SPOT}");
    expect(note).toContain('data-testid="account-needed" className={TOAST}');
    expect(note).not.toContain("left-1/2");
  });
});
