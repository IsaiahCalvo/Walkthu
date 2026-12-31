import { describe, expect, it } from "vitest";
import { POPUP_HEAD_BTN_CLASS, POPUP_HEAD_CLASS } from "./popup-styles";

// KAL-1018: on a 375px phone the card narrows to the room beside its node.
// Three 44px buttons left the Tag 45px there, so "Node 2" read "No…".
describe("Node pop-up head on a narrow card", () => {
  it("lets its buttons give up width to the Tag, and keeps them 44px tall", () => {
    expect(POPUP_HEAD_CLASS).toContain("@container");
    expect(POPUP_HEAD_BTN_CLASS).toContain("@max-[240px]:pointer-coarse:w-9");
    expect(POPUP_HEAD_BTN_CLASS).toContain("pointer-coarse:h-11");
  });
});
