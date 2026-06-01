// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TemplateCategoryGrid } from "./template-category-grid";
import type { NodeTypeRecord } from "@/lib/walkthroughs";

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

function renderGrid(
  overrides: Partial<Parameters<typeof TemplateCategoryGrid>[0]> = {},
) {
  const props: Parameters<typeof TemplateCategoryGrid>[0] = {
    nodeTypes: [nodeType("door", "Door"), nodeType("window", "Window")],
    selectedTypeId: "door",
    creating: false,
    typeName: "",
    pending: false,
    onSelectType: vi.fn(),
    onStartCreate: vi.fn(),
    onTypeNameChange: vi.fn(),
    onCancelCreate: vi.fn(),
    onCreate: vi.fn(),
    ...overrides,
  };
  render(<TemplateCategoryGrid {...props} />);
  return props;
}

describe("TemplateCategoryGrid", () => {
  afterEach(() => {
    cleanup();
  });

  it("selects a category tile", () => {
    const props = renderGrid();

    fireEvent.click(screen.getByRole("button", { name: /Window/i }));

    expect(props.onSelectType).toHaveBeenCalledWith("window");
  });

  it("enters create mode from the add category tile", () => {
    const props = renderGrid();

    fireEvent.click(screen.getByRole("button", { name: /Add category/i }));

    expect(props.onStartCreate).toHaveBeenCalledTimes(1);
  });

  it("handles create tile keyboard and disabled state", () => {
    const props = renderGrid({ creating: true, typeName: "" });

    const addButton = screen.getByRole("button", { name: "Add" });
    expect((addButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Switch" },
    });
    expect(props.onTypeNameChange).toHaveBeenCalledWith("Switch");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(props.onCancelCreate).toHaveBeenCalledTimes(1);
  });

  it("creates from Enter or Add when a name is present", () => {
    const props = renderGrid({ creating: true, typeName: "Switch" });

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(props.onCreate).toHaveBeenCalledTimes(2);
    expect((screen.getByRole("button", { name: "Add" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
