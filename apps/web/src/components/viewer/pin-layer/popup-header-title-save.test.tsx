// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useReducer, type Dispatch } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateNodeAction } from "@/app/actions/node-actions";
import { PopupHeader } from "./popup-header";
import type { PinLayerAction } from "./pin-state";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

/** Mirrors PinLayer: every keystroke feeds the title back as initialTitle. */
function Harness() {
  const [title, setTitle] = useReducer(
    (current: string, action: PinLayerAction) =>
      action.type === "NODE_TITLE_OPTIMISTIC" ? action.title : current,
    "Node 1",
  );
  return (
    <PopupHeader
      walkthroughId="walk-1"
      nodeId="node-1"
      initialTitle={title}
      freshFocus={false}
      dispatch={setTitle as Dispatch<PinLayerAction>}
    />
  );
}

describe("PopupHeader title save", () => {
  it("gives the Node card Close and Expand buttons 44px touch targets", () => {
    render(<Harness />);
    for (const name of ["Close popup", "Expand menu"]) {
      const button = screen.getByRole("button", { name });
      expect(button.classList).toContain("pointer-coarse:h-11");
      expect(button.classList).toContain("pointer-coarse:w-11");
    }
  });

  it("saves a typed title even though the title updates on every keystroke", async () => {
    render(<Harness />);
    const input = screen.getByTestId("popup-title");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Node 1 A" } });
    fireEvent.change(input, { target: { value: "Front door" } });
    await act(async () => {
      fireEvent.blur(input);
    });
    expect(updateNodeAction).toHaveBeenCalledWith({
      nodeId: "node-1",
      title: "Front door",
      expected: { title: "Node 1" },
    });
  });

  // #1026: the last save won and nobody was told.
  it("shows the Tag someone else gave the Node meanwhile, not the one it had before", async () => {
    vi.mocked(updateNodeAction).mockResolvedValueOnce({ ok: false, reason: "changed elsewhere", renamedTo: "Back door" });
    render(<Harness />);
    const input = screen.getByTestId<HTMLInputElement>("popup-title");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Front door" } });
    await act(async () => {
      fireEvent.blur(input);
    });
    expect(input.value).toBe("Back door");
  });

  it("does not save when the title ends where it started", async () => {
    render(<Harness />);
    const input = screen.getByTestId("popup-title");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Node 1x" } });
    fireEvent.change(input, { target: { value: "Node 1" } });
    await act(async () => {
      fireEvent.blur(input);
    });
    expect(updateNodeAction).not.toHaveBeenCalled();
  });
});
