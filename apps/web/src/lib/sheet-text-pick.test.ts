import { expect, it } from "vitest";
import { sheetTextPick } from "./sheet-text-pick";

const page = { left: 40, top: 20, width: 400, height: 200 } as DOMRect;
const run = { left: 90, right: 140, top: 120, bottom: 170 } as DOMRect;

it.each([[0, .125, .5], [90, .5, .75], [180, .75, .25], [270, .25, .125], [-90, .25, .125]])(
  "restores the selected text to PDF coordinates at %i degrees", (angle, xPct, yPct) => {
    const pick = sheetTextPick(" Lobby ", [run, run], page, angle);
    expect(pick?.text).toBe("Lobby");
    expect(pick?.quads).toHaveLength(1);
    expect(pick?.quads[0]?.[0]).toEqual({ xPct, yPct });
  });

it("rejects empty, out-of-page and oversized selections", () => {
  expect(sheetTextPick(" ", [run], page, 0)).toBeNull();
  expect(sheetTextPick("Room", [run], { ...page, left: 800 } as DOMRect, 0)).toBeNull();
  expect(sheetTextPick("a".repeat(16001), [run], page, 0)).toBeNull();
});
