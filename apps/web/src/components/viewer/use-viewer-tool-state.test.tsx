// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ToolId } from "./viewer-toolbar";
import { selectionModeStore } from "./survey/selection-mode-store";
import { useViewerToolState } from "./use-viewer-tool-state";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";

function ToolHarness({
  viewerId = "viewer",
  initialTool = "select",
  readonly = false,
  isActive = true,
}: {
  viewerId?: string;
  initialTool?: ToolId;
  readonly?: boolean;
  isActive?: boolean;
}) {
  const { activeTool, setActiveTool } = useViewerToolState({
    initialTool,
    readonly,
    isActive,
  });

  return (
    <div>
      <span data-testid={`${viewerId}-active-tool`}>{activeTool}</span>
      <button type="button" onClick={() => setActiveTool("pen")}>
        Set pen
      </button>
      <input aria-label="Text field" />
    </div>
  );
}

describe("useViewerToolState", () => {
  it("keeps the selected full or partial eraser mode when E activates it", () => {
    render(<ToolHarness />);
    const store=getStrokeStyleStore();
    for(const mode of ["entire","partial"] as const) {
      store.setEraserSettings({mode}); fireEvent.keyDown(window,{key:"e"});
      expect(screen.getByTestId("viewer-active-tool").textContent).toBe("eraser");
      expect(store.getState().eraser.mode).toBe(mode);
    }
  });
  afterEach(() => {
    cleanup();
  });

  it("puts down the armed tool with Escape after light popups yield", () => {
    render(<ToolHarness initialTool="pen"/>);
    const dismissed=new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true});dismissed.preventDefault();
    window.dispatchEvent(dismissed);
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");
    fireEvent.keyDown(window,{key:"Escape"});
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
  });

  it("switches tools from edit-mode keyboard shortcuts", () => {
    render(<ToolHarness />);

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");

    fireEvent.keyDown(window, { key: "v" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: "a" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe(
      "shape-arrow",
    );
  });

  it("uses Survey's selection shortcuts and clears native text selection when leaving Text Select", () => {
    render(<ToolHarness />);
    fireEvent.keyDown(window, {key:"v",altKey:true});
    expect(selectionModeStore.getState().mode).toBe("lasso");
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");
    fireEvent.keyDown(window, {key:"V",shiftKey:true});
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("text-select");
    const range=document.createRange();
    range.selectNodeContents(screen.getByTestId("viewer-active-tool"));
    window.getSelection()?.addRange(range);
    expect(window.getSelection()?.isCollapsed).toBe(false);
    fireEvent.keyDown(window, {key:"v"});
    expect(selectionModeStore.getState().mode).toBe("rectangle");
    expect(window.getSelection()?.isCollapsed).toBe(true);
  });

  it("temporarily switches to pan while space is held", () => {
    render(<ToolHarness initialTool="pen" />);

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: " ", code: "Space", repeat: true });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");
  });

  it("ignores tool shortcuts from editable targets", () => {
    render(<ToolHarness />);

    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "p" });
    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "r" });

    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");
  });

  it("blocks readonly mutation tools but keeps select and temporary pan available", () => {
    render(<ToolHarness initialTool="pen" readonly />);

    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");
  });

  it("gives tool and held-Space ownership to only the active viewer", () => {
    const { rerender } = render(<TwoToolViewers activeViewerId="viewer-a" />);

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("viewer-a-active-tool").textContent).toBe("pen");
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: "h" });
    expect(screen.getByTestId("viewer-a-active-tool").textContent).toBe(
      "highlighter",
    );
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("select");

    rerender(<TwoToolViewers activeViewerId="viewer-b" />);
    fireEvent.keyDown(window, { key: "e" });
    expect(screen.getByTestId("viewer-a-active-tool").textContent).toBe(
      "highlighter",
    );
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("eraser");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("pan");

    rerender(<TwoToolViewers activeViewerId="viewer-a" />);
    expect(screen.getByTestId("viewer-a-active-tool").textContent).toBe(
      "highlighter",
    );
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("eraser");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-a-active-tool").textContent).toBe(
      "highlighter",
    );
    expect(screen.getByTestId("viewer-b-active-tool").textContent).toBe("eraser");
  });
});

function TwoToolViewers({ activeViewerId }: { activeViewerId: string }) {
  return (
    <>
      <ToolHarness
        viewerId="viewer-a"
        initialTool="select"
        isActive={activeViewerId === "viewer-a"}
      />
      <ToolHarness
        viewerId="viewer-b"
        initialTool="select"
        isActive={activeViewerId === "viewer-b"}
      />
    </>
  );
}
