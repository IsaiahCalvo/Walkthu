import { describe, expect, it } from "vitest";
import {
  categoryMenuItems,
  deleteTemplatesConfirm,
  dragTarget,
  edgeSwipeCommits,
  emptyCategoriesText,
  filterTemplates,
  edgeScrollSpeed,
  moveItem,
  neighbourShift,
  stepOrder,
  shareOutcomeText,
  wentOnline,
  readsAgainOnNet,
  swipeOutcome,
  templateIsReadOnly,
  templateMenuItems,
  templatesCountLabel,
} from "./templatesModel";

describe("the phone's Templates rules", () => {
  it("keeps the web's menus, order and reasons", () => {
    expect(templateMenuItems({ readOnly: false, atTemplateLimit: false }).map((item) => item.label))
      .toEqual(["Rename", "Duplicate", "Copy", "Share", "Delete"]);
    const shared = templateMenuItems({ readOnly: true, atTemplateLimit: true });
    expect(shared.find((item) => item.action === "rename")?.disabledReason).toBe("Only the template owner can rename this template.");
    expect(shared.find((item) => item.action === "duplicate")?.disabledReason).toBe("Free plan limit reached. Upgrade to Pro to duplicate.");
    expect(shared.find((item) => item.action === "copy")?.disabledReason).toBe("Free plan limit reached. Upgrade to Pro to copy.");
    expect(categoryMenuItems({ hasOtherOwnTemplate: false }).filter((item) => item.disabledReason).map((item) => item.action)).toEqual(["move", "copy"]);
    expect(categoryMenuItems({ hasOtherOwnTemplate: true, offline: true }).filter((item) => !item.disabledReason).map((item) => item.action)).toEqual(["rename"]);
    expect(deleteTemplatesConfirm(2).title).toBe("Delete 2 templates forever?");
  });

  it("counts, searches and says why a list is empty", () => {
    expect(templatesCountLabel({ shown: 2, total: 5, searching: true, atLimit: false })).toBe("2 of 5 templates");
    expect(templatesCountLabel({ shown: 1, total: 1, searching: false, atLimit: true })).toBe("1 template · Free plan limit reached");
    const rows = [
      { id: "a", name: "Office", description: null, categories: [{ id: "c", name: "Camera", color: null }] },
      { id: "b", name: "Roof", description: null, categories: [] },
    ];
    expect(filterTemplates(rows, " CAM ").map((row) => row.id)).toEqual(["a"]);
    expect(emptyCategoriesText({ readOnly: true, searching: false })).toBe("No categories in this template.");
    expect(templateIsReadOnly({ ownerId: "them" }, "me")).toBe(true);
    expect(templateIsReadOnly({ ownerId: undefined }, "me")).toBe(false);
  });

  it("commits Survey's back swipe past 18% of the width (64 to 96px) or on a flick", () => {
    expect(edgeSwipeCommits(71, 0, 390)).toBe(true);
    expect(edgeSwipeCommits(70, 0, 390)).toBe(false);
    expect(edgeSwipeCommits(95, 0, 1000)).toBe(false);
    expect(edgeSwipeCommits(10, 0.4, 390)).toBe(true);
  });

  it("settles a swiped row as Survey's does", () => {
    expect(swipeOutcome(-120, 0, 228, 390, true)).toBe("open");
    expect(swipeOutcome(-100, 0, 228, 390, true)).toBe("shut");
    expect(swipeOutcome(-230, 0, 228, 390, true)).toBe("full");
    expect(swipeOutcome(-20, -1, 228, 390, true)).toBe("open");
    expect(swipeOutcome(-200, 1, 228, 390, true)).toBe("shut");
  });

  it("opens the gap a dragged row will land in", () => {
    expect(dragTarget(0, 100, 44, 5)).toBe(2);
    expect(dragTarget(0, -100, 44, 5)).toBe(0);
    expect([0, 1, 2, 3].map((index) => neighbourShift(index, 0, 2, 44))).toEqual([0, -44, -44, 0]);
    expect([0, 1, 2, 3].map((index) => neighbourShift(index, 3, 1, 44))).toEqual([0, 44, 44, 0]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("reads and sends again only when the connection comes back (KAL-945)", () => {
    // NetInfo's first answer, at subscribe, is not a change.
    expect(wentOnline(undefined, true)).toBe(false);
    expect(wentOnline(true, true)).toBe(false);
    expect(wentOnline(true, false)).toBe(false);
    expect(wentOnline(false, true)).toBe(true);
    expect(wentOnline(null, true)).toBe(false);
    // Marked Offline after a failed request: any connected answer reads again.
    expect(readsAgainOnNet(true, true, true)).toBe(true);
    expect(readsAgainOnNet(true, true, false)).toBe(false);
    expect(readsAgainOnNet(true, false, true)).toBe(false);
    expect(readsAgainOnNet(false, true, false)).toBe(true);
  });

  it("tries every template in a share and names the ones that didn't go", () => {
    expect(shareOutcomeText([{ name: "A", reason: null }, { name: "B", reason: null }], "pat@x.com"))
      .toEqual({ ok: true, partial: false, text: "Shared with pat@x.com. It waits under their Shared with me." });
    expect(shareOutcomeText([{ name: "A", reason: null }, { name: "B", reason: "Already waiting." }, { name: "C", reason: null }], "pat@x.com"))
      .toEqual({ ok: true, partial: true, text: "Shared 2 of 3 with pat@x.com. Not shared: “B” (Already waiting.)." });
    expect(shareOutcomeText([{ name: "A", reason: "No account." }], "pat@x.com")).toEqual({ ok: false, partial: false, text: "No account." });
  });

  it("scrolls a long list near its edges while a row is lifted, and moves a row one step for the screen reader", () => {
    expect(edgeScrollSpeed(400, 100, 700)).toBe(0);
    expect(edgeScrollSpeed(100, 100, 700)).toBe(-14);
    expect(edgeScrollSpeed(128, 100, 700)).toBe(-7);
    expect(edgeScrollSpeed(700, 100, 700)).toBe(14);
    expect(edgeScrollSpeed(900, 100, 700)).toBe(14);
    expect(edgeScrollSpeed(110, 100, 180)).toBe(0);
    expect(stepOrder(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(stepOrder(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(stepOrder(["a", "b", "c"], 0, -1)).toBeNull();
    expect(stepOrder(["a", "b", "c"], 2, 1)).toBeNull();
  });
});
