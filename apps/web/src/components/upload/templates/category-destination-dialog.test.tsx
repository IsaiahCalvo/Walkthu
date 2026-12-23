// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, resetBackLayersForTests } from "@/lib/back-layer";
import { CategoryDestinationDialog } from "./category-destination-dialog";

const templates = [
  { id: "t2", name: "Lighting", description: "", nodeTypes: [] },
  { id: "t3", name: "Doors", description: "", nodeTypes: [] },
];

function renderDialog(props: Partial<Parameters<typeof CategoryDestinationDialog>[0]> = {}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <CategoryDestinationDialog
      mode="move"
      count={2}
      templates={templates}
      selectedTemplateId="t2"
      pending={false}
      onTemplateChange={vi.fn()}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onCancel, onConfirm };
}

async function back(): Promise<void> {
  await act(async () => {
    window.history.back();
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
});

describe("CategoryDestinationDialog on a phone (KAL-931 P1)", () => {
  it("is the shared bottom sheet, with Move pinned in its foot under a scrolling body", () => {
    renderDialog({ phone: true });
    const sheet = screen.getByRole("dialog", { name: "Move or copy" });
    expect(sheet.classList.contains("phone-sheet")).toBe(true);
    const foot = sheet.querySelector(".phone-sheet__foot") as HTMLElement;
    expect(foot).toBeTruthy();
    expect(within(foot).getByRole("button", { name: "Move" })).toBeTruthy();
    expect(within(foot).getByRole("button", { name: "Cancel" })).toBeTruthy();
    // The app's own list, not a browser <select>.
    expect(within(sheet).getByRole("button", { name: "Destination template" }).textContent).toBe("Lighting");
  });

  it("moves or copies from the sheet, as the desktop card does", () => {
    const { onConfirm } = renderDialog({ phone: true });
    const copy = screen.getByRole("radio", { name: "Copy" });
    screen.getByRole("radio", { name: "Move" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(copy);
    fireEvent.click(copy);
    expect(copy.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(onConfirm).toHaveBeenCalledWith("t2", "copy");
  });

  it("closes on Back with one layer, and not while it is working", async () => {
    const { onCancel } = renderDialog({ phone: true });
    expect(backLayerCount()).toBe(1);
    await back();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("stays open on Escape while it is working", () => {
    const { onCancel } = renderDialog({ phone: true, pending: true });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("names an accept sheet for what it does", () => {
    renderDialog({ phone: true, mode: "accept", count: 1, itemName: "Camera" });
    const sheet = screen.getByRole("dialog", { name: "Accept category" });
    expect(within(sheet).getByRole("heading", { name: "Camera" })).toBeTruthy();
    expect(within(sheet).queryByRole("radiogroup")).toBeNull();
  });
});

describe("CategoryDestinationDialog on a desktop", () => {
  it("stays the centred card, focusing the switch, with one Back layer", async () => {
    const { onCancel } = renderDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog.classList.contains("phone-sheet")).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Move" })));
    expect(backLayerCount()).toBe(1);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("starts on Close when there is no switch, and picks from the app's own list", async () => {
    const onTemplateChange = vi.fn();
    renderDialog({ mode: "accept", count: 1, itemName: "Camera", onTemplateChange });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" })));
    fireEvent.click(screen.getByRole("button", { name: "Destination template" }));
    fireEvent.click(screen.getByRole("option", { name: "Doors" }));
    expect(onTemplateChange).toHaveBeenCalledWith("t3");
  });
});
