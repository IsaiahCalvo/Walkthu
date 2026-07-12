import { describe, expect, it, vi } from "vitest";
import { closeTabAndViewer } from "./tab-shell-close";

describe("closeTabAndViewer", () => {
  it("unmounts a closed viewer and activates Home when closing the active PDF", () => {
    const closeTab = vi.fn();
    const closeWalkthroughViewer = vi.fn();
    const activateHome = vi.fn();
    const activateWalkthrough = vi.fn();

    closeTabAndViewer({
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

    expect(closeTab).toHaveBeenCalledWith(1);
    expect(closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(activateHome).toHaveBeenCalledTimes(1);
    expect(activateWalkthrough).not.toHaveBeenCalled();
  });

  it("does not change routes when closing an inactive PDF", () => {
    const closeTab = vi.fn();
    const closeWalkthroughViewer = vi.fn();
    const activateHome = vi.fn();
    const activateWalkthrough = vi.fn();

    closeTabAndViewer({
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
    expect(activateHome).not.toHaveBeenCalled();
    expect(activateWalkthrough).not.toHaveBeenCalled();
  });
});
