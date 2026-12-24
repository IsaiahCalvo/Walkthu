import { describe, expect, it } from "vitest";
import { steppedTab, tabStepForKey } from "./use-tab-keys";
import type { TabId } from "./tab-state";

const none = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false };
const both = { ...none, altKey: true, shiftKey: true };
const tab = (walkthroughId: string) => ({ kind: "walkthrough", walkthroughId }) as TabId;
const tabs = [{ kind: "home" } as TabId, tab("a"), tab("b"), tab("c")];

describe("tab keys", () => {
  it("reads Alt+Shift+] and [ by the key's place", () => {
    expect(tabStepForKey({ ...both, code: "BracketRight" })).toBe(1);
    expect(tabStepForKey({ ...both, code: "BracketLeft" })).toBe(-1);
    expect(tabStepForKey({ ...both, ctrlKey: true, code: "BracketLeft" })).toBe(0);
    expect(tabStepForKey({ ...none, code: "BracketRight" })).toBe(0);
  });

  it("steps through open files, wrapping round and leaving Home out", () => {
    expect(steppedTab(tabs, 1, 1)).toBe(2);
    expect(steppedTab(tabs, 3, 1)).toBe(1);
    expect(steppedTab(tabs, 1, -1)).toBe(3);
    expect(steppedTab(tabs, 0, 1)).toBe(1);
    expect(steppedTab(tabs, 0, -1)).toBe(3);
    expect(steppedTab([tabs[0], tabs[1]], 1, 1)).toBeNull();
    expect(steppedTab([tabs[0]], 0, 1)).toBeNull();
  });
});
