// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// #620: Settings and Sign out were 28px tall on a phone, too small for a thumb.
describe("account menu rows on a phone", () => {
  const source = readFileSync(join(__dirname, "avatar-menu.tsx"), "utf8");

  it("one-line rows grow to 44px on touch screens and phones", () => {
    const row = source.match(/const ROW = `([^`]*)`/)?.[1] ?? "";
    expect(row.split(/\s+/)).toEqual(expect.arrayContaining(["pointer-coarse:h-11", "max-md:h-11"]));
  });

  it("the two-line row is at least 44px there too", () => {
    const row = source.match(/const ROW_TWO_LINES = `([^`]*)`/)?.[1] ?? "";
    expect(row.split(/\s+/)).toEqual(
      expect.arrayContaining(["pointer-coarse:min-h-11", "max-md:min-h-11"]),
    );
  });
});
