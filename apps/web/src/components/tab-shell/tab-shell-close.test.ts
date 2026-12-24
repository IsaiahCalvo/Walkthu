import { describe, expect, it, vi } from "vitest";
import { closeTabAndActivateFallback, closeTabsAndActivateFallback } from "./tab-shell-close";
import type { TabId } from "./tab-state";

describe("closeTabAndActivateFallback", () => {
  it("cleans up and closes the active walkthrough before activating Home", () => {
    const closeWalkthroughViewer = vi.fn();
    const closeTab = vi.fn();
    const activateHome = vi.fn();
    const activateWalkthrough = vi.fn();

    closeTabAndActivateFallback({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
      ],
      activeIndex: 1,
      closingIndex: 1,
      closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });

    expect(closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(closeTab).toHaveBeenCalledWith(1);
    expect(activateHome).toHaveBeenCalledOnce();
    expect(activateWalkthrough).not.toHaveBeenCalled();
    expect(
      closeWalkthroughViewer.mock.invocationCallOrder[0],
    ).toBeLessThan(closeTab.mock.invocationCallOrder[0]!);
    expect(closeTab.mock.invocationCallOrder[0]).toBeLessThan(
      activateHome.mock.invocationCallOrder[0]!,
    );
  });

  it("activates the preceding walkthrough after closing the active tab", () => {
    const closeWalkthroughViewer = vi.fn();
    const closeTab = vi.fn();
    const activateHome = vi.fn();
    const activateWalkthrough = vi.fn();

    closeTabAndActivateFallback({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
        { kind: "walkthrough", walkthroughId: "walk-2", name: "Roof" },
      ],
      activeIndex: 2,
      closingIndex: 2,
      closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });

    expect(closeWalkthroughViewer).toHaveBeenCalledWith("walk-2");
    expect(closeTab).toHaveBeenCalledWith(2);
    expect(activateHome).not.toHaveBeenCalled();
    expect(activateWalkthrough).toHaveBeenCalledWith("walk-1");
  });

  it("activates the next drawing when the first drawing closes", () => {
    const activateWalkthrough = vi.fn();
    closeTabAndActivateFallback({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
        { kind: "walkthrough", walkthroughId: "walk-2", name: "Roof" },
      ],
      activeIndex: 1,
      closingIndex: 1,
      closeTab: vi.fn(),
      closeWalkthroughViewer: vi.fn(),
      activateHome: vi.fn(),
      activateWalkthrough,
    });
    expect(activateWalkthrough).toHaveBeenCalledWith("walk-2");
  });

  it("does not change routes when closing an inactive walkthrough", () => {
    const closeWalkthroughViewer = vi.fn();
    const closeTab = vi.fn();
    const activateHome = vi.fn();
    const activateWalkthrough = vi.fn();

    closeTabAndActivateFallback({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
        { kind: "walkthrough", walkthroughId: "walk-2", name: "Roof" },
      ],
      activeIndex: 2,
      closingIndex: 1,
      closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });

    expect(closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(closeTab).toHaveBeenCalledWith(1);
    expect(activateHome).not.toHaveBeenCalled();
    expect(activateWalkthrough).not.toHaveBeenCalled();
  });
});

describe("closeTabsAndActivateFallback", () => {
  const tabs: TabId[] = [
    { kind: "home" },
    ...["a", "b", "c"].map((id) => ({ kind: "walkthrough" as const, walkthroughId: id, name: id })),
  ];
  const run = (activeIndex: number, closingIds: string[]) => {
    const calls = { closeTab: vi.fn(), closeWalkthroughViewer: vi.fn(), activateHome: vi.fn(), activateWalkthrough: vi.fn() };
    closeTabsAndActivateFallback({ tabs, activeIndex, closingIds, ...calls });
    return calls;
  };

  it("closes every tab from the right and goes Home", () => {
    const calls = run(2, ["a", "b", "c"]);
    expect(calls.closeTab.mock.calls).toEqual([[3], [2], [1]]);
    expect(calls.activateHome).toHaveBeenCalledOnce();
  });

  it("moves to the tab that is kept when the open one closes", () => {
    const calls = run(1, ["a", "b"]);
    expect(calls.activateWalkthrough).toHaveBeenCalledWith("c");
    expect(calls.activateHome).not.toHaveBeenCalled();
  });

  it("stays on the open tab when it is kept", () => {
    const calls = run(2, ["a", "c"]);
    expect(calls.activateWalkthrough).not.toHaveBeenCalled();
    expect(calls.activateHome).not.toHaveBeenCalled();
  });
});
