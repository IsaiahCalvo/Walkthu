// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SmartDeleteDialog } from "./smart-delete-dialog";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
});
afterEach(cleanup);

describe("SmartDeleteDialog", () => {
  it("names the one Node it asks about", () => {
    render(<SmartDeleteDialog open nodeTitle="C-1-01" attachedContent={["1 photo"]} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByText('Delete "C-1-01"?')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Node" })).toBeTruthy();
  });

  it("says how much a whole pick would delete (#1087)", () => {
    const onConfirm = vi.fn();
    render(
      <SmartDeleteDialog open nodeTitle="C-1-01" nodeCount={6} annotationCount={1} withContentCount={2} onClose={vi.fn()} onConfirm={onConfirm} />,
    );
    expect(screen.getByText("Delete 6 Nodes and 1 annotation?")).toBeTruthy();
    expect(screen.getByText("2 of the Nodes have notes, media or audio attached.")).toBeTruthy();
    screen.getByRole("button", { name: "Delete all" }).click();
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
