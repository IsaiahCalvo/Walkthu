// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabStrip } from "./tab-strip";

vi.mock("./avatar-menu", () => ({
  AvatarMenu: () => null,
}));

afterEach(cleanup);

const user = { id: "user-1", email: "user@example.com", displayName: "User" };

describe("TabStrip activation", () => {
  it("does nothing when Home is already active", () => {
    const actions = createActions();
    const onActivateHome = vi.fn();
    const onActivateWalkthrough = vi.fn();

    render(
      <TabStrip
        state={{
          tabs: [
            { kind: "home" },
            { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
          ],
          activeIndex: 0,
        }}
        actions={actions}
        user={user}
        onActivateHome={onActivateHome}
        onActivateWalkthrough={onActivateWalkthrough}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Home tab" }));

    expect(actions.setActive).not.toHaveBeenCalled();
    expect(onActivateHome).not.toHaveBeenCalled();
    expect(onActivateWalkthrough).not.toHaveBeenCalled();
  });

  it("does nothing when a walkthrough is already active", () => {
    const actions = createActions();
    const onActivateHome = vi.fn();
    const onActivateWalkthrough = vi.fn();

    render(
      <TabStrip
        state={{
          tabs: [
            { kind: "home" },
            { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
          ],
          activeIndex: 1,
        }}
        actions={actions}
        user={user}
        onActivateHome={onActivateHome}
        onActivateWalkthrough={onActivateWalkthrough}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lobby" }));

    expect(actions.setActive).not.toHaveBeenCalled();
    expect(onActivateHome).not.toHaveBeenCalled();
    expect(onActivateWalkthrough).not.toHaveBeenCalled();
  });

  it("activates an inactive walkthrough once", () => {
    const actions = createActions();
    const onActivateHome = vi.fn();
    const onActivateWalkthrough = vi.fn();

    render(
      <TabStrip
        state={{
          tabs: [
            { kind: "home" },
            { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
          ],
          activeIndex: 0,
        }}
        actions={actions}
        user={user}
        onActivateHome={onActivateHome}
        onActivateWalkthrough={onActivateWalkthrough}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lobby" }));

    expect(actions.setActive).toHaveBeenCalledTimes(1);
    expect(actions.setActive).toHaveBeenCalledWith(1);
    expect(onActivateWalkthrough).toHaveBeenCalledTimes(1);
    expect(onActivateWalkthrough).toHaveBeenCalledWith("wt-1", 1);
    expect(onActivateHome).not.toHaveBeenCalled();
  });
});

function createActions() {
  return {
    openWalkthrough: vi.fn(),
    closeTab: vi.fn(),
    setActive: vi.fn(),
  };
}
