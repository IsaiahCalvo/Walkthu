// Walkthru #970: at desk size the View card opened (its button lit) but could
// not be seen or pressed. The right rail's slot rested at clip-path inset(0),
// and a clip-path clips fixed-position children too, so the card that opens
// left of the 48px rail was cut away and every click on it fell through to
// the page. At rest the slot now clips only its right side: top, bottom and
// left stay open, so a card or popover out of the rail shows whole.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const viewer = readFileSync(path.resolve(__dirname, "walkthrough-viewer.tsx"), "utf8");
const slot = viewer.match(/id=\{notesRailRootId\}[\s\S]*?\/>/)?.[0] ?? "";

/** The slot's resting clip at desk size, as [top, right, bottom, left] in px. */
function deskInsets() {
  const desk = slot.match(/(?<![\w:-])\[clip-path:inset\(([^)\]]*)\)\]/)?.[1];
  if (desk == null) return null;
  const parts = desk.split("_").map((part) => Number.parseFloat(part));
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

describe("the right rail's slot never hides what opens out of it (#970)", () => {
  it("leaves top, bottom and left open at desk size, so the View card at 1280 shows whole", () => {
    const insets = deskInsets();
    expect(insets).not.toBeNull();
    // The View card sits at x 930 to 1232 and y 548 to 785 at 1280x800, all
    // of it left of the rail at 1232. A negative inset paints past that side.
    expect(insets!.left).toBeLessThanOrEqual(-1280);
    expect(insets!.top).toBeLessThanOrEqual(-800);
    expect(insets!.bottom).toBeLessThanOrEqual(-800);
    expect(insets!.right).toBe(0);
  });

  it("still never clips with overflow, which would cut the card too, and stays off on a phone", () => {
    expect(slot).not.toMatch(/overflow-(hidden|clip)/);
    expect(slot).toContain("phone:[clip-path:none]");
    // The rail's own panel slides inside the slot, so the slot itself never moves.
    expect(slot).not.toContain("data-panel-glide=");
  });
});
