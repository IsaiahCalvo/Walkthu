// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { STORAGE_KEY, useTabState, type TabId } from "./tab-state";

const savedTabs: TabId[] = [
  { kind: "home" },
  { kind: "walkthrough", walkthroughId: "wt-1", name: "First" },
  { kind: "walkthrough", walkthroughId: "wt-2", name: "Second" },
];

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("tab startup", () => {
  it("opens Home with saved walkthrough tabs still available", () => {
    const { result } = renderHook(() => useTabState());

    act(() => result.current.applyHydratedTabs(savedTabs));

    expect(result.current.tabs).toEqual(savedTabs);
    expect(result.current.activeIndex).toBe(0);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual(
      savedTabs,
    );
  });

  it("opens an explicit walkthrough link on that walkthrough", () => {
    const { result } = renderHook(() => useTabState());

    act(() => result.current.applyHydratedTabs(savedTabs, "wt-2"));

    expect(result.current.activeIndex).toBe(2);
  });
});
