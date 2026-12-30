// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";
import { NodeSelectionToolbarProvider, useNodeSelectionToolbar } from "./node-selection-toolbar-context";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { NodeTypePicker } from "./node-type-picker";
import { readDockChoice, writeDockChoice } from "../viewer-session";
import { SelectedNodeToolbar } from "./selected-node-toolbar";
import { saveNodeChange } from "./node-change-outbox";

vi.mock("./node-change-outbox", () => ({ saveNodeChange: vi.fn(async () => ({ ok: true, updatedAt: "" })) }));

function ToolbarSlot() {
  const { hasPickedNode, setToolbarSlot } = useNodeSelectionToolbar();
  return hasPickedNode ? <div ref={setToolbarSlot} /> : null;
}

function category(id: string): NodeTypeRecord {
  return {
    id, name: id, walkthrough_id: null, template_id: "template",
    color: "#111111", fill_color: "#ffffff", glyph: null, text_color: null,
    icon_storage_path: null, icon_mode: "inset", icon_offset_x: 0, icon_offset_y: 0, icon_scale: 1,
  };
}

const node: NodeRecord = {
  id: "node-1", title: "Door", nodeTypeId: "A", pageIndex: 0, floor_id: "floor",
  xPct: 0.5, yPct: 0.5, updated_at: "", created_during_recording_id: null,
};
const nodeTypes = [category("A"), category("B")];

describe("selected node toolbar", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the picked category after release, changes the picked node, and clears on deselect", async () => {
    const dispatch = vi.fn();
    const renderViewer = (picked: NodeRecord | null, dragging: boolean, isActive = true) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walk", isActive }}>
        <NodeSelectionToolbarProvider>
          <ToolbarSlot />
          <SelectedNodeToolbar
            walkthroughId="walk"
            node={picked}
            nodeTypes={nodeTypes}
            templates={[]}
            dragging={dragging}
            dispatch={dispatch}
          />
        </NodeSelectionToolbarProvider>
      </ViewerActiveStateProvider>
    );
    const view = render(renderViewer(node, true));
    expect(screen.queryByRole("toolbar", { name: "Selected node" })).toBeNull();
    view.rerender(renderViewer(node, false));
    const toolbar = within(screen.getByRole("toolbar", { name: "Selected node" }));
    expect(toolbar.getByRole("button", { name: "A" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toolbar.getByRole("button", { name: "B" }));
    await waitFor(() => expect(saveNodeChange).toHaveBeenCalledWith("walk", "node-1", { nodeTypeId: "B" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_TYPE_OPTIMISTIC", pinId: "node-1", nodeTypeId: "B" });
    fireEvent.click(toolbar.getByRole("button", { name: "Open node details: Door" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SIDEBAR_OPENED", pinId: "node-1" });
    view.rerender(renderViewer(node, false, false));
    expect(screen.queryByRole("toolbar", { name: "Selected node" })).toBeNull();
    view.rerender(renderViewer(node, false, true));
    expect(screen.getByRole("button", { name: "Open node details: Door" })).toBeTruthy();
    view.rerender(renderViewer(null, false));
    expect(screen.queryByRole("toolbar", { name: "Selected node" })).toBeNull();
  });
  it("preserves the saved placement category when changing an existing node", async () => {
    const choice = { templateId: "template", nodeTypeId: "A" };
    writeDockChoice("placement", choice);
    const dispatch = vi.fn();
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "placement", isActive: true }}>
        <NodeSelectionToolbarProvider>
          <ToolbarSlot />
          <SelectedNodeToolbar walkthroughId="placement" node={node} nodeTypes={nodeTypes}
            templates={[]} dragging={false} dispatch={dispatch} />
        </NodeSelectionToolbarProvider>
      </ViewerActiveStateProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    await waitFor(() => expect(saveNodeChange).toHaveBeenCalledWith("placement", node.id, { nodeTypeId: "B" }));
    expect(readDockChoice("placement")).toEqual(choice);
  });

  it("keeps the dock and popup from racing to save different categories", async () => {
    let finishSave!: () => void;
    vi.mocked(saveNodeChange).mockImplementationOnce(
      () => new Promise((resolve) => { finishSave = () => resolve({ ok: true, updatedAt: "" }); }),
    );
    const dispatch = vi.fn();
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk", isActive: true }}>
        <NodeSelectionToolbarProvider>
          <ToolbarSlot />
          <SelectedNodeToolbar walkthroughId="walk" node={node} nodeTypes={nodeTypes}
            templates={[]} dragging={false} dispatch={dispatch} />
          <NodeTypePicker walkthroughId="walk" nodeId={node.id} nodeTypeId={node.nodeTypeId}
            nodeTypes={nodeTypes} dispatch={dispatch} />
        </NodeSelectionToolbarProvider>
      </ViewerActiveStateProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    const picker = screen.getByTestId("node-type-select") as HTMLButtonElement;
    expect(picker.disabled).toBe(true);
    fireEvent.click(picker);
    expect(screen.queryByRole("option")).toBeNull();
    expect(saveNodeChange).toHaveBeenCalledTimes(1);
    finishSave();
    await waitFor(() => expect(picker.disabled).toBe(false));
  });

});
