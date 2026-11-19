// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SelectionModeProvider, useSelectionMode } from "./selection-mode";

function PickedMode({ label }: { label: string }) {
  const { mode, choose } = useSelectionMode();
  return <section aria-label={label}>
    <span>{mode}</span><button onClick={() => choose("text")}>Pick text</button>
    <input aria-label="Notes" />
  </section>;
}

afterEach(() => { cleanup(); localStorage.clear(); });

it("switches only the active drawing, preserves native typing, and seeds newly opened drawings", () => {
  const arm = vi.fn(), backgroundArm = vi.fn();
  render(<>
    <SelectionModeProvider isActive activeTool="select" onSelectTool={arm}><PickedMode label="first" /></SelectionModeProvider>
    <SelectionModeProvider isActive={false} activeTool="pan" onSelectTool={backgroundArm}><PickedMode label="second" /></SelectionModeProvider>
  </>);
  const first = within(screen.getByRole("region", { name: "first" }));
  const second = within(screen.getByRole("region", { name: "second" }));
  fireEvent.keyDown(window, { key: "√", code: "KeyV", altKey: true });
  expect(first.getByText("lasso")).toBeTruthy();
  expect(second.getByText("rectangle")).toBeTruthy();
  fireEvent.keyDown(first.getByRole("textbox"), { key: "V", shiftKey: true });
  expect(arm).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(window, { key: "V", shiftKey: true });
  expect(first.getByText("text")).toBeTruthy();
  expect(backgroundArm).not.toHaveBeenCalled();
  render(<SelectionModeProvider isActive={false} activeTool="select" onSelectTool={backgroundArm}><PickedMode label="third" /></SelectionModeProvider>);
  expect(within(screen.getByRole("region", { name: "third" })).getByText("text")).toBeTruthy();
  fireEvent.keyDown(window, { key: "v" });
  expect(first.getByText("rectangle")).toBeTruthy();
});
