// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ToolId } from "./viewer-toolbar";
import { useViewerToolState } from "./use-viewer-tool-state";

function ToolHarness({
  initialTool = "select",
  readonly = false,
}: {
  initialTool?: ToolId;
  readonly?: boolean;
}) {
  const { activeTool, setActiveTool } = useViewerToolState({
    initialTool,
    readonly,
  });

  return (
    <div>
      <span data-testid="active-tool">{activeTool}</span>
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
    expect(screen.getByTestId("active-tool").textContent).toBe("pen");

    fireEvent.keyDown(window, { key: "v" });
    expect(screen.getByTestId("active-tool").textContent).toBe("select");
  });

  it("temporarily switches to pan while space is held", () => {
    render(<ToolHarness initialTool="pen" />);

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("active-tool").textContent).toBe("pan");

    fireEvent.keyDown(window, { key: " ", code: "Space", repeat: true });
    expect(screen.getByTestId("active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("active-tool").textContent).toBe("pen");
  });

  it("ignores tool shortcuts from editable targets", () => {
    render(<ToolHarness />);

    fireEvent.keyDown(screen.getByLabelText("Text field"), { key: "p" });

    expect(screen.getByTestId("active-tool").textContent).toBe("select");
  });

  it("blocks readonly mutation tools but keeps select and temporary pan available", () => {
    render(<ToolHarness initialTool="pen" readonly />);

    expect(screen.getByTestId("active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("active-tool").textContent).toBe("select");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("active-tool").textContent).toBe("pan");

    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByTestId("active-tool").textContent).toBe("select");
  });
});
