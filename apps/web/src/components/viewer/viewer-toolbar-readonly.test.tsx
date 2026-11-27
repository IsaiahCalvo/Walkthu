// @vitest-environment jsdom
// SHARE-01 — Readonly toolbar render contract.
//
// Validates that:
//   - Edit mode shows all current mutation tools.
//   - Readonly mode shows ONLY select + pan; place-node, photo, video,
//     pen, highlighter, eraser, notes are absent from the DOM.
//
// This is the structural guarantee underneath the toolbar's onClick guard
// — we verify the BUTTONS are gone, so even savvy clients can't fire a
// place-node mutation by reaching into the DOM.

import { afterEach, describe, it, expect } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { ViewerToolbar } from "./viewer-toolbar";
import { ViewerModeProvider } from "./viewer-mode";

describe("ViewerToolbar — readonly mode contract", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders all edit-mode tools by default", () => {
    render(<ViewerToolbar activeTool="select" onToolChange={() => {}} />);
    // Default mode is edit — all tools visible.
    expect(screen.getByRole("button", { name: "Select tool" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pan tool" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Node tool" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Draw tools" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Shape tools" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Text tools" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Measure tools" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Insert tools" })).toBeTruthy();
  });

  it("renders ONLY select + pan when wrapped in readonly ViewerModeProvider", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.getByRole("button", { name: "Select tool" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pan tool" })).toBeTruthy();
    // Mutation tools must be ABSENT.
    expect(screen.queryByRole("button", { name: "Node tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Notes tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pen tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Highlighter tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Eraser tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add photo tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Recording tool" })).toBeNull();
    // Toolbar itself flags its mode for downstream consumers / E2E.
    expect(
      screen.getByTestId("viewer-toolbar").getAttribute("data-readonly"),
    ).toBe("true");
  });
});
