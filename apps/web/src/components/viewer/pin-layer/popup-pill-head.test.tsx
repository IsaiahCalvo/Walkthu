// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateNodeAction } from "@/app/actions/node-actions";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { draftKey } from "./pin-draft-persistence";
import { PopupPillHead } from "./popup-pill-head";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
}));

function renderPill(overrides: Partial<Parameters<typeof PopupPillHead>[0]> = {}) {
  const props: Parameters<typeof PopupPillHead>[0] = {
    walkthroughId: "walkthrough-1",
    nodeId: "node-1",
    initialTitle: "Kitchen",
    freshFocus: false,
    onPlusClick: vi.fn(),
    dispatch: vi.fn(),
    ...overrides,
  };
  render(<PopupPillHead {...props} />);
  return props;
}

function titleDraftKey() {
  return draftKey.node("walkthrough-1", "node-1", "title");
}

describe("PopupPillHead", () => {
  beforeEach(() => {
    vi.mocked(updateNodeAction).mockResolvedValue({
      ok: true,
      updatedAt: "2026-05-29T12:00:00Z",
    });
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("gives the Node pill plus button a 44px touch target", () => {
    renderPill();
    const plus = screen.getByRole("button", { name: "Add notes" });
    expect(plus.classList).toContain("pointer-coarse:h-11");
    expect(plus.classList).toContain("pointer-coarse:w-11");
  });

  it("opens notes from the plus button", () => {
    const props = renderPill();

    fireEvent.click(screen.getByRole("button", { name: "Add notes" }));

    expect(props.onPlusClick).toHaveBeenCalledTimes(1);
  });

  it("writes title drafts and dispatches optimistic updates while typing", () => {
    const props = renderPill();

    fireEvent.change(screen.getByLabelText("Tag"), {
      target: { value: "Pantry" },
    });

    expect(window.localStorage.getItem(titleDraftKey())).toBe("Pantry");
    expect(props.dispatch).toHaveBeenCalledWith({
      type: "NODE_TITLE_OPTIMISTIC",
      pinId: "node-1",
      title: "Pantry",
    });
  });

  it("saves and clears the draft on blur", async () => {
    const nodeUpdated = vi.fn();
    const removeNodeUpdated = addWalkthroughEventListener(
      "walkthrough.node.updated",
      nodeUpdated,
    );
    renderPill();

    const input = screen.getByLabelText("Tag");
    fireEvent.change(input, { target: { value: "Pantry" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(updateNodeAction).toHaveBeenCalledWith({
        nodeId: "node-1",
        title: "Pantry",
        expected: { title: "Kitchen" },
      });
      expect(window.localStorage.getItem(titleDraftKey())).toBeNull();
      expect(nodeUpdated).toHaveBeenCalled();
    });
    removeNodeUpdated();
  });

  it("blurs from Enter to save the title", async () => {
    renderPill();
    const input = screen.getByLabelText("Tag");

    fireEvent.change(input, { target: { value: "Pantry" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(updateNodeAction).toHaveBeenCalledWith({
        nodeId: "node-1",
        title: "Pantry",
        expected: { title: "Kitchen" },
      });
    });
  });

  it("reverts and clears drafts from Escape", () => {
    renderPill();
    const input = screen.getByLabelText("Tag") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "Pantry" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(input.value).toBe("Kitchen");
    expect(window.localStorage.getItem(titleDraftKey())).toBeNull();
  });

  it("reverts empty titles on blur", () => {
    const props = renderPill();
    const input = screen.getByLabelText("Tag") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);

    expect(input.value).toBe("Kitchen");
    expect(window.localStorage.getItem(titleDraftKey())).toBeNull();
    expect(props.dispatch).toHaveBeenLastCalledWith({
      type: "NODE_TITLE_OPTIMISTIC",
      pinId: "node-1",
      title: "Kitchen",
    });
  });
});
