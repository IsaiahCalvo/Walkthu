// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { publishAnnotationHistoryState } from "./stroke-layer/undo-command-bus";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerToolbar } from "./viewer-toolbar";

afterEach(cleanup);

describe("ViewerToolbar undo and redo", () => {
  it("requests only from the exact active viewer and disables while busy", () => {
    const requested = vi.fn();
    const remove = addWalkthroughEventListener(
      "walkthrough.annotations.history.requested",
      ({ detail }) => requested(detail),
    );
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    const undo = screen.getByRole("button", { name: "Undo" });
    expect((undo as HTMLButtonElement).disabled).toBe(true);
    act(() =>
      publishAnnotationHistoryState("walk-b", {
        canUndo: true,
        canRedo: true,
        busy: false,
      }),
    );
    expect((undo as HTMLButtonElement).disabled).toBe(true);
    act(() =>
      publishAnnotationHistoryState("walk-a", {
        canUndo: true,
        canRedo: false,
        busy: false,
      }),
    );
    fireEvent.click(undo);
    expect(requested).toHaveBeenCalledWith({
      walkthroughId: "walk-a",
      direction: "undo",
    });
    act(() =>
      publishAnnotationHistoryState("walk-a", {
        canUndo: true,
        canRedo: true,
        busy: true,
      }),
    );
    expect((undo as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Redo" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    remove();
  });

  it("fails closed without provider and hides controls in readonly", () => {
    const { rerender } = render(
      <ViewerToolbar activeTool="select" onToolChange={() => {}} />,
    );
    expect(
      (screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    rerender(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});
