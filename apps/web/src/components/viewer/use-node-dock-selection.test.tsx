// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { useNodeDockSelection } from "./use-node-dock-selection";

function nodeType(id: string, templateId: string | null): NodeTypeRecord {
  return {
    id,
    template_id: templateId,
    walkthrough_id: templateId ? null : "walkthrough-1",
    name: id,
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: id.slice(0, 1).toUpperCase(),
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
  };
}

function template(id: string, nodeTypes: NodeTypeRecord[] = []): TemplateRecord {
  return {
    id,
    name: id,
    description: null,
    nodeTypes,
  };
}

function SelectionHarness({
  templates,
  fallbackNodeTypes = [],
}: {
  templates: TemplateRecord[];
  fallbackNodeTypes?: NodeTypeRecord[];
}) {
  const {
    selectedTemplateId,
    selectedNodeTypeId,
    setSelectedTemplateId,
    setSelectedNodeTypeId,
  } = useNodeDockSelection({ templates, fallbackNodeTypes });

  return (
    <div>
      <span data-testid="selected-template">{selectedTemplateId ?? "none"}</span>
      <span data-testid="selected-node">{selectedNodeTypeId ?? "default"}</span>
      <button type="button" onClick={() => setSelectedTemplateId("template-2")}>
        Select template 2
      </button>
      <button type="button" onClick={() => setSelectedNodeTypeId("type-1")}>
        Select type 1
      </button>
      <button type="button" onClick={() => setSelectedNodeTypeId(null)}>
        Select default
      </button>
    </div>
  );
}

describe("useNodeDockSelection", () => {
  afterEach(() => {
    cleanup();
  });

  it("starts on the first template while keeping the Default node selected", () => {
    render(
      <SelectionHarness
        templates={[template("template-1", [nodeType("type-1", "template-1")])]}
      />,
    );

    expect(screen.getByTestId("selected-template").textContent).toBe("template-1");
    expect(screen.getByTestId("selected-node").textContent).toBe("default");
  });

  it("falls back when the selected template disappears", async () => {
    const { rerender } = render(
      <SelectionHarness
        templates={[
          template("template-1"),
          template("template-2", [nodeType("type-1", "template-2")]),
        ]}
      />,
    );

    fireEvent.click(screen.getByText("Select template 2"));
    fireEvent.click(screen.getByText("Select type 1"));
    expect(screen.getByTestId("selected-template").textContent).toBe("template-2");

    rerender(<SelectionHarness templates={[template("template-1")]} />);

    await waitFor(() => {
      expect(screen.getByTestId("selected-template").textContent).toBe(
        "template-1",
      );
      expect(screen.getByTestId("selected-node").textContent).toBe("default");
    });
  });

  it("clears a deleted node type but preserves fallback node types", async () => {
    const fallback = nodeType("type-1", null);
    const { rerender } = render(
      <SelectionHarness templates={[template("template-1")]} fallbackNodeTypes={[fallback]} />,
    );

    fireEvent.click(screen.getByText("Select type 1"));
    expect(screen.getByTestId("selected-node").textContent).toBe("type-1");

    rerender(
      <SelectionHarness templates={[template("template-1")]} fallbackNodeTypes={[fallback]} />,
    );
    expect(screen.getByTestId("selected-node").textContent).toBe("type-1");

    rerender(<SelectionHarness templates={[template("template-1")]} />);
    await waitFor(() => {
      expect(screen.getByTestId("selected-node").textContent).toBe("default");
    });
  });

  it("handles an empty template list", () => {
    render(<SelectionHarness templates={[]} />);

    expect(screen.getByTestId("selected-template").textContent).toBe("none");
    expect(screen.getByTestId("selected-node").textContent).toBe("default");
  });
});
