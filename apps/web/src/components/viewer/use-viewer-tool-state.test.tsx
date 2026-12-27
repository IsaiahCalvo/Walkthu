// @vitest-environment jsdom

import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ToolId } from "./viewer-toolbar";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";
import { markEscapeDropsPick, useViewerToolState } from "./use-viewer-tool-state";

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
  afterEach(() => {
    cleanup();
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

  it("uses Survey’s measurement chords even when Alt changes the typed character", () => {
    render(<ToolHarness />);
    for (const [code, tool] of [["KeyL", "measure-length"], ["KeyA", "measure-area"], ["KeyP", "measure-perimeter"]]) {
      fireEvent.keyDown(window, { key: "∏", code, altKey: true, shiftKey: true });
      expect(screen.getByTestId("viewer-active-tool").textContent).toBe(tool);
    }
  });

  it("temporarily switches to pan while space is held", () => {
    render(<ToolHarness initialTool="pen" />);

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: " ", code: "Space", repeat: true });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    const release = createEvent.keyUp(window, { key: " ", code: "Space" });
    Object.defineProperty(release, "timeStamp", { value: release.timeStamp + 400 });
    fireEvent(window, release);
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");
  });

  it("swaps to Pan on a quick tap of Space and back on the next, as Survey", () => {
    render(<ToolHarness initialTool="pen" />);
    const tap = () => {
      fireEvent.keyDown(window, { key: " ", code: "Space" });
      fireEvent.keyUp(window, { key: " ", code: "Space" });
    };
    const tool = () => screen.getByTestId("viewer-active-tool").textContent;
    tap();
    expect(tool()).toBe("pan");
    tap();
    expect(tool()).toBe("pen");
    // Another tool picked in between forgets the first.
    tap();
    fireEvent.keyDown(window, { key: "e" });
    fireEvent.keyDown(window, { key: "m" });
    tap();
    expect(tool()).toBe("pan");
  });

  it("brings the tool back after a short drag with Space down", () => {
    render(<ToolHarness initialTool="pen" />);
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    fireEvent.pointerDown(document.body);
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");
  });

  it("makes Shift+E the partial eraser and E keep the mode, as Survey", () => {
    getStrokeStyleStore().setEraserSettings({ mode: "entire" });
    render(<ToolHarness />);
    fireEvent.keyDown(window, { key: "e" });
    expect(getStrokeStyleStore().getState().eraser.mode).toBe("entire");
    fireEvent.keyDown(window, { key: "E", shiftKey: true });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("eraser");
    expect(getStrokeStyleStore().getState().eraser.mode).toBe("partial");
  });

  it("ignores tool shortcuts from editable targets", () => {
    render(<ToolHarness />);

    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "p" });
    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "r" });

    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("select");
  });

  it("blocks readonly mutation tools and falls back to Pan", () => {
    render(<ToolHarness initialTool="pen" readonly />);

    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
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

  it("drops the Node tool and drawing tools back to Pan on Escape, as Survey (#409)", () => {
    render(<ToolHarness initialTool="place-node" />);
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pen");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
  });

  it.each([
    ["pen", "pen"],
    ["stamp", "pan"],
  ] as const)("an Escape that drops a pick leaves %s on %s", (tool, after) => {
    const mark = (event: KeyboardEvent) => markEscapeDropsPick(event);
    window.addEventListener("keydown", mark, true);
    render(<ToolHarness initialTool={tool} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", mark, true);
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe(after);
  });

  it("does not drop the active tool when Escape is pressed in an input or already prevented", () => {
    render(<ToolHarness initialTool="place-node" />);

    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    const cancelFirst = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", cancelFirst, true);
    try {
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");
    } finally {
      window.removeEventListener("keydown", cancelFirst, true);
    }

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
  });

  it("lets an open node card, dialog, menu, or laser pointer close on Escape first, then drops the Node tool on the next Escape", () => {
    const { rerender } = render(
      <>
        <ToolHarness initialTool="place-node" />
        <div data-testid="pin-popup">Node card</div>
      </>,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    rerender(
      <>
        <ToolHarness initialTool="place-node" />
        <div role="dialog">Shortcuts</div>
      </>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    rerender(
      <>
        <ToolHarness initialTool="place-node" />
        <div role="menu">Share menu</div>
      </>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    rerender(
      <>
        <ToolHarness initialTool="place-node" />
        <div data-laser-layer="" />
      </>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("place-node");

    // Once overlays are closed, Escape drops the Node tool back to Pan.
    rerender(<ToolHarness initialTool="place-node" />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
  });

  it("cancels temporary Space-pan cleanly when Escape is pressed", () => {
    render(<ToolHarness initialTool="place-node" />);

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("viewer-active-tool").textContent).toBe("pan");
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
