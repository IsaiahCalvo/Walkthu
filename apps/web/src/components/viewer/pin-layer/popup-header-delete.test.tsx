// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PopupHeader } from "./popup-header";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("PopupHeader Delete Node", () => {
  it("shows Delete Node, sized for a finger, and asks the layer to delete the Node", () => {
    const onDelete = vi.fn();
    render(
      <PopupHeader walkthroughId="walk-1" nodeId="node-1" initialTitle="Camera 1" freshFocus={false} dispatch={vi.fn()} onDelete={onDelete} />,
    );
    const button = screen.getByRole("button", { name: "Delete Node" });
    expect(button.classList).toContain("pointer-coarse:h-11");
    fireEvent.click(button);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("has no Delete where the Node can't be deleted", () => {
    render(<PopupHeader walkthroughId="walk-1" nodeId="node-1" initialTitle="Camera 1" freshFocus={false} dispatch={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Delete Node" })).toBeNull();
  });
});
