import { describe, expect, it } from "vitest";
import { planTopBar, widestSubtoolsWidth } from "@/vendor/survey-viewer/src/utils/responsiveToolbar.js";
import { WIDEST_SET } from "./use-tool-row-place";

// The bar as measured in a 1440 px window: Undo and Redo, Pan to Node, the
// five groups, Share and Start.
const bar = { barWidth: 1440, startRight: 72, leftBlockWidth: 109, exportLeft: 1294, clusterWidth: 164, loadoutReserve: widestSubtoolsWidth(6, WIDEST_SET) };

describe("where the tool row stands", () => {
  it("puts Draw to Insert on the middle of the bar", () => {
    expect(planTopBar(bar).clusterLeft).toBe(720 - 82);
  });

  it("leaves room for the longest set before the buttons on the right", () => {
    const { clusterLeft } = planTopBar({ ...bar, barWidth: 1024, exportLeft: 878 });
    expect(clusterLeft + bar.clusterWidth + bar.loadoutReserve).toBeLessThanOrEqual(878 - 8);
  });

  it("never puts Pan over Undo and Redo", () => {
    const { clusterLeft } = planTopBar({ ...bar, barWidth: 700, exportLeft: 554 });
    expect(clusterLeft - bar.leftBlockWidth).toBeGreaterThanOrEqual(bar.startRight);
  });
});
