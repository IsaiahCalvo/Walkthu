// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { ViewerToolbar, type ToolId } from "./viewer-toolbar";

import { SelectionModeProvider, useSelectionMode } from "./selection/selection-mode";

function ImportedShapePick() {
  const { showImportedShape } = useSelectionMode();
  return <>
    <button onClick={() => showImportedShape("page-1", "shape-ellipse")}>Pick circle</button>
    <button onClick={() => showImportedShape("page-1", null)}>Clear picked mark</button>
  </>;
}

function ToolbarHarness() {
  const [activeTool, setActiveTool] = useState<ToolId>("pan");
  return (
    <ViewerToolbar
      activeTool={activeTool}
      onToolChange={setActiveTool}
      actions={<button type="button">Start</button>}
      nodeDock={<div data-testid="node-tool-row">Node types</div>}
    />
  );
}

function PortaledToolbarHarness() {
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <ViewerToolbar
        activeTool="pen"
        onToolChange={() => undefined}
        subRowPortalTarget={portalTarget}
      />
      <div ref={setPortalTarget} data-testid="subrow-slot" />
    </>
  );
}

afterEach(cleanup);

describe("ViewerToolbar Survey layout", () => {
  it("shows the picked imported shape tool while Select stays active", () => {
    render(
      <SelectionModeProvider isActive activeTool="select" onSelectTool={() => undefined}>
        <ViewerToolbar activeTool="select" onToolChange={() => undefined} />
        <ImportedShapePick />
      </SelectionModeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pick circle" }));
    expect(screen.getByRole("button", { name: "Ellipse tool" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Select tool" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "Selection mode" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear picked mark" }));
    expect(screen.getByRole("group", { name: "Selection mode" })).toBeTruthy();
  });

  it("ports the sub tool row into the rail-bounded viewer slot", () => {
    render(<PortaledToolbarHarness />);
    const slot = screen.getByTestId("subrow-slot");
    const subRow = screen.getByTestId("viewer-tool-subrow");

    expect(subRow.parentElement).toBe(slot);
    expect(subRow.className).toContain("h-9");
    expect(subRow.className).toContain("border-b");
    expect(subRow.className).toContain("overflow-x-auto");
    expect(subRow.className).toContain("overflow-y-hidden");
    expect(
      within(screen.getByTestId("viewer-toolbar")).queryByTestId(
        "viewer-tool-subrow",
      ),
    ).toBeNull();
  });

  it("arms each measurement from one menu and shows the chosen glyph", () => {
    render(<ToolbarHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Shape tools" }));
    expect(screen.queryByRole("button", { name: "Measure area tool" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    expect(screen.getByRole("option", { name: "Page scale…" })).toBeTruthy();
    for (const name of ["Area", "Length", "Perimeter"]) {
      const option = screen.getByRole("option", { name });
      const optionIcon = option.querySelector(".chrome-menu__sample")?.innerHTML;
      fireEvent.click(option);
      const button = screen.getByRole("button", { name: "Measure" });
      expect(button.getAttribute("aria-pressed")).toBe("true");
      expect(button.innerHTML).toContain(optionIcon);
      expect(screen.queryByRole("option", { name })).toBeNull();
      fireEvent.click(button);
    }
  });

  it("keeps tool names in the shared tooltip instead of the buttons", () => {
    render(<ToolbarHarness />);
    const shapeButton = screen.getByRole("button", { name: "Shape tools" });
    expect(shapeButton.textContent).toBe("");
    expect(shapeButton.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Shapes");

    fireEvent.click(screen.getByRole("button", { name: "Draw tools" }));
    const penButton = screen.getByRole("button", { name: "Pen tool" });
    expect(penButton.textContent).toBe("");
    expect(penButton.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Pen");
    expect(penButton.hasAttribute("title")).toBe(false);
  });

  it("uses Survey's live tool icons and fixed group icons", () => {
    render(<ToolbarHarness />);
    const selectIcon = screen
      .getByRole("button", { name: "Select tool" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    const panIcon = screen
      .getByRole("button", { name: "Pan tool" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    expect(selectIcon?.style.mask).toContain("/survey-icons/tools/select.svg");
    expect(panIcon?.style.mask).toContain("/survey-icons/tools/pan.svg");
    for (const [name, file] of [
      ["Draw tools", "draw-group"],
      ["Shape tools", "shapes-group"],
      ["Text tools", "text-group"],
    ]) {
      expect(
        screen
          .getByRole("button", { name })
          .querySelector<HTMLElement>("span[aria-hidden='true']")?.style.mask,
      ).toContain(`/survey-icons/tools/${file}.svg`);
    }
    expect(
      screen.getByRole("button", {
        name: /current tool is pinned|pin current tool/i,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /^(hide|show) pinned tools$/i }),
    ).toBeTruthy();
  });

  it("keeps the requested tool order and opens each group inline, as Survey does", () => {
    render(<ToolbarHarness />);
    const toolbar = screen.getByTestId("viewer-toolbar");
    const orderedLabels = [
      "Pan tool",
      "Select tool",
      "Node tool",
      "Draw tools",
      "Shape tools",
      "Text tools",
    ];
    const buttons = orderedLabels.map((label) =>
      within(toolbar).getByRole("button", { name: label }),
    );
    for (let index = 0; index < buttons.length - 1; index += 1) {
      expect(
        buttons[index].compareDocumentPosition(buttons[index + 1]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Draw tools" }));
    const drawRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(drawRow).getByRole("button", { name: "Pen tool" }),
    ).toBeTruthy();
    expect(
      within(drawRow).getByRole("button", { name: "Highlighter tool" }),
    ).toBeTruthy();
    expect(
      within(drawRow).getByRole("button", { name: "Eraser tool" }),
    ).toBeTruthy();
    expect(screen.getByTestId("annotation-tool-dock")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Shape tools" }));
    const shapeRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(shapeRow).getByRole("button", { name: "Line tool" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Arrow tool" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Rectangle tool" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Ellipse tool" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Text tools" }));
    const textRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(textRow).getByRole("button", { name: "Text tool" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Callout tool" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Node tool" }));
    expect(screen.getByTestId("node-tool-row")).toBeTruthy();
  });
});
