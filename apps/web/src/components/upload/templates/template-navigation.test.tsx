// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CreateTemplateForm,
  TemplateListSidebar,
  TemplateSelectBar,
  TemplatesPanelHeader,
} from "./template-navigation";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

function nodeType(id: string, name: string): NodeTypeRecord {
  return {
    id,
    template_id: "template-1",
    walkthrough_id: null,
    name,
    color: "#111111",
    fill_color: "#ffffff",
    text_color: "#000000",
    glyph: name.slice(0, 1),
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
  };
}

function template(
  id: string,
  name: string,
  nodeTypes: NodeTypeRecord[] = [nodeType(`${id}-type`, "Door")],
): TemplateRecord {
  return {
    id,
    name,
    description: `${name} description`,
    nodeTypes,
  };
}

describe("template navigation", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the header count and Survey's page-head search", () => {
    const onQueryChange = vi.fn();
    render(
      <TemplatesPanelHeader templateCount={3} query="" onQueryChange={onQueryChange} />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Templates" })).toBeTruthy();
    expect(screen.getByRole("banner").textContent).toContain("3 templates");
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "Light" } });
    expect(onQueryChange).toHaveBeenCalledWith("Light");
    // New template sits at the head of the list, as in Survey, not here.
    expect(screen.queryByRole("button", { name: "New template" })).toBeNull();
  });

  it("puts New template at the head of the list, and Upgrade there at the plan limit", () => {
    const onCreateClick = vi.fn();
    const onUpgradeClick = vi.fn();
    const props = {
      templates: [template("template-1", "Electrical")],
      selectedTemplateId: "template-1",
      onSelectTemplate: vi.fn(),
      onStartSelect: vi.fn(),
    };
    const { rerender } = render(<TemplateListSidebar {...props} onCreateClick={onCreateClick} />);
    fireEvent.click(screen.getByRole("button", { name: "New template" }));
    expect(onCreateClick).toHaveBeenCalledTimes(1);
    rerender(<TemplateListSidebar {...props} onCreateClick={onCreateClick} atTemplateLimit onUpgradeClick={onUpgradeClick} />);
    expect(screen.queryByRole("button", { name: "New template" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));
    expect(onUpgradeClick).toHaveBeenCalledTimes(1);
  });

  it("says when a search matches no template", () => {
    render(<TemplateListSidebar templates={[]} searching selectedTemplateId="" onSelectTemplate={vi.fn()} />);
    expect(screen.getByText("No templates match your search.")).toBeTruthy();
  });

  it("handles create form editing, cancel, and disabled create", () => {
    const onNameChange = vi.fn();
    const onCancel = vi.fn();
    const onCreate = vi.fn();
    const { rerender } = render(
      <CreateTemplateForm
        name=""
        pending={false}
        onNameChange={onNameChange}
        onCancel={onCancel}
        onCreate={onCreate}
      />,
    );

    const createButton = screen.getByRole("button", { name: "Create" });
    expect((createButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("e.g. Lighting plan"), {
      target: { value: "Lighting" },
    });
    expect(onNameChange).toHaveBeenCalledWith("Lighting");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <CreateTemplateForm
        name="Lighting"
        pending={false}
        onNameChange={onNameChange}
        onCancel={onCancel}
        onCreate={onCreate}
      />,
    );
    expect(
      (screen.getByRole("button", { name: "Create" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("renders empty state and selects templates", () => {
    const onSelectTemplate = vi.fn();
    const { rerender } = render(
      <TemplateListSidebar
        templates={[]}
        selectedTemplateId=""
        onSelectTemplate={onSelectTemplate}
        onStartSelect={vi.fn()}
        headless
      />,
    );

    // A phone's list, the only pane there, says so.
    expect(screen.getByText("No templates yet")).toBeTruthy();
    // Nothing to select, so no Select button at all.
    expect(screen.queryByRole("button", { name: "Select" })).toBeNull();

    const first = template("template-1", "Electrical", [
      nodeType("type-1", "Door"),
      nodeType("type-2", "Window"),
    ]);
    const second = template("template-2", "Lighting");
    rerender(
      <TemplateListSidebar
        templates={[first, second]}
        selectedTemplateId={first.id}
        onSelectTemplate={onSelectTemplate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Lighting/i }));
    expect(onSelectTemplate).toHaveBeenCalledWith(second);
    // The Electrical row counts its two Categories.
    expect(screen.getByRole("button", { name: /Electrical/i }).textContent).toContain("2");
  });

  it("supports template select mode and bulk actions", () => {
    const first = template("template-1", "Electrical");
    const second = template("template-2", "Lighting");
    const onStartSelect = vi.fn();
    const onToggleTemplate = vi.fn();
    const onSelectAll = vi.fn();
    const onDuplicateSelected = vi.fn();
    const onShareSelected = vi.fn();
    const onDeleteSelected = vi.fn();

    const { rerender } = render(
      <TemplateListSidebar
        templates={[first, second]}
        selectedTemplateId={first.id}
        onSelectTemplate={vi.fn()}
        selectMode={false}
        selectedTemplateIds={[]}
        onStartSelect={onStartSelect}
        onToggleTemplate={onToggleTemplate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(onStartSelect).toHaveBeenCalledTimes(1);

    rerender(
      <TemplateListSidebar
        templates={[first, second]}
        selectedTemplateId={first.id}
        onSelectTemplate={vi.fn()}
        selectMode
        selectedTemplateIds={[second.id]}
        onStartSelect={onStartSelect}
        onToggleTemplate={onToggleTemplate}
        selectBar={(
          <TemplateSelectBar
            count={1}
            total={2}
            onSelectAll={onSelectAll}
            onDuplicateSelected={onDuplicateSelected}
            onShareSelected={onShareSelected}
            onDeleteSelected={onDeleteSelected}
          />
        )}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Electrical/i }));
    expect(onToggleTemplate).toHaveBeenCalledWith(first.id);

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Select none" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(onDuplicateSelected).toHaveBeenCalledTimes(1);
    const shareButton = screen.getByRole("button", { name: "Share" });
    expect(shareButton.textContent).toBe("");
    fireEvent.click(shareButton);
    expect(onShareSelected).toHaveBeenCalledTimes(1);
    const deleteButton = screen.getByRole("button", { name: "Delete forever" });
    expect(deleteButton.textContent).toBe("");
    fireEvent.click(deleteButton);
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Move/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Copy/i })).toBeNull();
  });
});
