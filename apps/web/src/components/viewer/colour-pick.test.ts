import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const files = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx") && !file.startsWith("vendor"));
const using = (pattern: RegExp) => files.filter((file) => pattern.test(readFileSync(path.join(root, file), "utf8")));

/** Owner 2026-12-31 (KAL-1076): "Anywhere where the user is allowed to select a color, they should have a color picker." */
describe("every color choice has the app's own picker", () => {
  it("never opens the browser's color window", () => {
    expect(using(/<input[^>]*type="color"/)).toEqual([]);
  });

  it("draws bare discs only where a picker comes with them", () => {
    expect(using(/<QuickColourDots\b/).sort()).toEqual([
      "components/viewer/colour-pick.tsx",
      "components/viewer/markup-style-controls.tsx",
    ]);
  });
});
