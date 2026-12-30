// Tester on 973: in the View card, a press on a cell that isn't chosen showed
// the hover grey, never --pressed. The hover rule outranked the press rule.
// The hover rule now steps aside while the cell is pressed.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "view-card.css"), "utf8");

it("never paints a pressed cell with its hover grey", () => {
  const hover = css.match(/\.view-card-calm__cell[^{]*:hover \{[^}]*\}/)?.[0] ?? "";
  expect(hover).toContain("background: var(--surface-3)");
  expect(hover).toContain(":not(:active)");
  const press = css.match(/\.view-card-calm__cell:active[^{]*\{[^}]*\}/)?.[0] ?? "";
  // One step past the hover fill: in light, --pressed is the hover fill.
  expect(press).toContain("background: var(--pressed-2)");
});
