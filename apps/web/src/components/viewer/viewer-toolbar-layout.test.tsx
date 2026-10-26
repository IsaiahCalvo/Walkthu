import { INLINE_ICON_ASSETS } from "./survey/inline-icon-assets";
// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { useState } from "react";
import { TooltipProvider, resetTooltipTiming } from "./survey/tabs/Tooltip";
import { ViewerToolIcon, ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { makeGhost } from "./survey/utils/loadoutTransition";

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

afterEach(() => { cleanup(); resetTooltipTiming(); vi.useRealTimers(); });

describe("ViewerToolbar Survey layout", () => {
  it("keeps the outgoing formatting row positioned after animation copies lose data hooks", () => {
    render(<PortaledToolbarHarness />);
    const holder = document.querySelector<HTMLElement>("[data-chrome-settings-holder]")!;
    const copy = makeGhost(holder.cloneNode(true)) as HTMLElement;
    expect(copy.hasAttribute("data-chrome-settings-holder")).toBe(false);
    expect(copy.style.position).toBe("absolute");
    expect(copy.style.top).toBe("50%");
    expect(copy.style.display).toBe("flex");
  });
  it("orders the shape slots like Survey so their glyphs morph into Draw and Text",()=>{
    render(<ToolbarHarness/>);fireEvent.click(screen.getByRole("button",{name:"Shape tools"}));
    const slot=document.querySelector("[data-toolbar-subtools]")!;
    expect(within(slot as HTMLElement).getAllByRole("button")[0].getAttribute("aria-label")).toBe("Rectangle tool");
  });

  it("keeps the Select group cursor fixed while its right-hand modes change", () => {
    render(<ToolbarHarness/>);
    const select=screen.getByRole("button",{name:"Select tool"});
    expect(select.querySelector<HTMLElement>("span")?.style.mask).toContain(INLINE_ICON_ASSETS["select-group-rounded.svg"]);
    fireEvent.click(select);fireEvent.click(screen.getByRole("button",{name:"Text Select"}));
    expect(select.querySelector<HTMLElement>("span")?.style.mask).toContain(INLINE_ICON_ASSETS["select-group-rounded.svg"]);
  });

  it("puts Select modes in the shared right-hand tool slot after every group icon", () => {
    render(<ToolbarHarness/>);
    fireEvent.click(screen.getByRole("button",{name:"Select tool"}));
    const modes=screen.getByRole("group",{name:"Selection mode"});
    expect(modes.closest("[data-toolbar-subtools]")).not.toBeNull();
    expect(screen.getByRole("button",{name:"Text tools"}).compareDocumentPosition(modes)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for(const button of within(modes).getAllByRole("button")) expect(button.getAttribute("data-morph-icon")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Draw tools"}));
    expect(screen.getByRole("button",{name:"Pen tool"}).closest("[data-toolbar-subtools]")).not.toBeNull();
    expect(screen.getByRole("button",{name:"Pen tool"}).getAttribute("data-morph-icon")).toBe("pen");
  });

  it("shows a picked mark's group tools while Select still owns the pick", () => {
    render(<ViewerActiveStateProvider value={{walkthroughId:"viewer-1",isActive:true}}><ViewerToolbar activeTool="select" onToolChange={()=>undefined}/></ViewerActiveStateProvider>);
    fireEvent(window,new CustomEvent("walkthrough.stroke.selectionStyle.changed",{detail:{walkthroughId:"viewer-1",selection:{kind:"pen",tool:"shape-rect",color:"#111111",widthPx:2,opacity:1}}}));
    expect(screen.getByRole("button",{name:"Rectangle tool"})).toBeTruthy();
    expect(screen.queryByRole("group",{name:"Selection mode"})).toBeNull();
    expect(screen.getByRole("button",{name:"Shape tools"}).getAttribute("aria-pressed")).toBe("false");
  });

  it("ports the sub tool row into the full-width viewer slot", () => {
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

  it("keeps selected annotation formatting available under Pan and Text Select", () => {
    const {rerender}=render(<ViewerActiveStateProvider value={{walkthroughId:"viewer-1",isActive:true}}><ViewerToolbar activeTool="pan" onToolChange={()=>undefined}/></ViewerActiveStateProvider>);
    fireEvent(window,new CustomEvent("walkthrough.stroke.selectionStyle.changed",{detail:{walkthroughId:"viewer-1",selection:{kind:"pen",tool:"callout",color:"#111111",widthPx:14,opacity:1}}}));
    expect(screen.getByTestId("stroke-style-panel")).toBeTruthy();
    rerender(<ViewerActiveStateProvider value={{walkthroughId:"viewer-1",isActive:true}}><ViewerToolbar activeTool="text-select" onToolChange={()=>undefined}/></ViewerActiveStateProvider>);
    expect(screen.getByTestId("stroke-style-panel")).toBeTruthy();
  });

  it("uses Survey tooltip wait-once timing and hides on press", () => {
    vi.useFakeTimers();
    resetTooltipTiming();
    render(<TooltipProvider><ToolbarHarness /></TooltipProvider>);
    const shapeButton = screen.getByRole("button", { name: "Shape tools" });
    expect(shapeButton.textContent).toBe("");
    fireEvent.mouseEnter(shapeButton);
    expect(screen.queryByText("Shapes")).toBeNull();
    act(() => vi.advanceTimersByTime(399));
    expect(screen.queryByText("Shapes")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText("Shapes").getAttribute("aria-hidden")).toBe("true");
    fireEvent.mouseLeave(shapeButton);
    const drawButton = screen.getByRole("button", { name: "Draw tools" });
    fireEvent.mouseEnter(drawButton);
    expect(screen.getByText("Draw")).toBeTruthy();
    fireEvent.mouseDown(drawButton);
    expect(screen.queryByText("Draw")).toBeNull();
    fireEvent.click(drawButton);
    const penButton = screen.getByRole("button", { name: "Pen tool" });
    expect(penButton.textContent).toBe("");
    fireEvent.keyDown(document, { key: "Tab" });
    act(() => penButton.focus());
    expect(screen.getByText("Pen P")).toBeTruthy();
  });

  it("sizes the main row and toolbar glyphs without changing pinned controls", () => {
    render(<ToolbarHarness />);
    const toolbar = screen.getByTestId("viewer-toolbar");
    expect(toolbar.firstElementChild?.className).toContain("h-9");
    const pan = screen.getByRole("button", { name: "Pan tool" });
    expect(pan.className).toContain("h-7 w-7");
    expect(pan.querySelector<HTMLElement>("span[aria-hidden='true']")?.style.width).toBe("16px");
    expect(screen.getByRole("button", { name: /^(hide|show) pinned tools$/i }).className).toContain("h-9 w-9");
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Select tool" }));
    for (const button of within(screen.getByRole("group", { name: "Selection mode" })).getAllByRole("button")) {
      expect(button.className).toContain("h-7 w-7");
      expect(button.hasAttribute("title")).toBe(false);
    }
  });

  it("keeps the default icon size used by the existing pinned dock", () => {
    const { container } = render(<ViewerToolIcon icon="survey-pan" />);
    expect(container.querySelector<HTMLElement>("span")?.style.width).toBe("20px");
  });

  it("uses Survey's live tool icons and fixed group icons", () => {
    render(<ToolbarHarness />);
    const selectIcon = screen
      .getByRole("button", { name: "Select tool" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    const panIcon = screen
      .getByRole("button", { name: "Pan tool" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    expect(selectIcon?.style.mask).toContain(
      INLINE_ICON_ASSETS["select-group-rounded.svg"],
    );
    expect(panIcon?.style.mask).toContain(INLINE_ICON_ASSETS["pan-hand-closed.svg"]);

    expect(
      screen
        .getByRole("button", { name: "Draw tools" })
        .querySelector("path")
        ?.getAttribute("d"),
    ).toContain("M12 3H5");
    expect(
      screen
        .getByRole("button", { name: "Shape tools" })
        .querySelector("span[aria-hidden='true']")
        ?.getAttribute("style"),
    ).toContain(INLINE_ICON_ASSETS["shapes.svg"]);
    expect(
      screen
        .getByRole("button", { name: "Text tools" })
        .querySelector("path")
        ?.getAttribute("d"),
    ).toContain("M3 7V5a2");
    expect(
      screen.getByRole("button", {
        name: /current tool is pinned|pin current tool/i,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /^(hide|show) pinned tools$/i }),
    ).toBeTruthy();
  });

  it("keeps tools on the main row and formatting in the second row", () => {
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
    const drawRow = screen.getByTestId("viewer-tool-subrow");
    expect(within(drawRow).getByTestId("annotation-tool-dock")).toBeTruthy();
    expect(within(drawRow).queryByRole("button", {name: "Pen tool"})).toBeNull();
    expect(
      within(toolbar).getByRole("button", { name: "Pen tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Highlighter tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Eraser tool" }),
    ).toBeTruthy();
    expect(screen.getByTestId("annotation-tool-dock")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Shape tools" }));
    const shapeRow = screen.getByTestId("viewer-tool-subrow");
    expect(within(shapeRow).getByRole("button", {name: "Style"})).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Line tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Arrow tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Rectangle tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Ellipse tool" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Text tools" }));
    const textRow = screen.getByTestId("viewer-tool-subrow");
    expect(within(textRow).getByRole("button", {name: "Font"})).toBeTruthy();
    expect(within(toolbar).getByRole("button", { name: "Text tool" }).querySelector("span[aria-hidden='true']")?.getAttribute("style")).toContain(INLINE_ICON_ASSETS["text-box-selection.svg"]);
    expect(
      within(toolbar).getByRole("button", { name: "Text tool" }),
    ).toBeTruthy();
    expect(
      within(toolbar).getByRole("button", { name: "Callout tool" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Node tool" }));
    expect(screen.getByTestId("node-tool-row")).toBeTruthy();
  });
});
