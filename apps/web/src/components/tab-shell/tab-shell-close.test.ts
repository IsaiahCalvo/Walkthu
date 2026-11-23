import { describe, expect, it, vi } from "vitest";
import { closeTabAndActivateFallback } from "./tab-shell-close";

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
