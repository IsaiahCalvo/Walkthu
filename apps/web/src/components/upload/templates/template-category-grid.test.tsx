// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { restrictToElement, TemplateCategoryGrid } from "./template-category-grid";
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

function rect({
  left,
  top,
  width,
  height,
}: {
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

function renderGrid(
  overrides: Partial<Parameters<typeof TemplateCategoryGrid>[0]> = {},
) {
  const props = gridProps(overrides);
  render(<TemplateCategoryGrid {...props} />);
  return props;
}

function gridProps(
  overrides: Partial<Parameters<typeof TemplateCategoryGrid>[0]> = {},
) {
  return {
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
  } satisfies Parameters<typeof TemplateCategoryGrid>[0];
}

describe("TemplateCategoryGrid", () => {
  afterEach(() => {
    cleanup();
  });

  it("selects a category tile", () => {
    const props = renderGrid();

    expect(screen.getByRole("button", { name: "Drag Door" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Drag Window" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Select Window" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Window" }));

    expect(props.onSelectType).toHaveBeenCalledWith("window");
  });

  it("gives a phone's one line to the name or to Select, so no row moves", () => {
    const { rerender } = render(<TemplateCategoryGrid {...gridProps({ phone: true })} />);
    const name = () => screen.getByText("Categories");
    expect(name().className).not.toContain("sr-only");
    rerender(<TemplateCategoryGrid {...gridProps({ phone: true, selectMode: true, onStartSelect: vi.fn() })} />);
    expect(name().className).toContain("sr-only");
  });

  it("tells a phone where to add the first Category", () => {
    renderGrid({ phone: true, nodeTypes: [] });
    expect(screen.getByText("No categories yet. Tap + to add one.")).toBeTruthy();
  });

  it("hydrates drag handle accessibility IDs without a mismatch", async () => {
    const props = gridProps();
    const serverMarkup = renderToString(<TemplateCategoryGrid {...props} />);
    const container = document.createElement("div");
    container.innerHTML = serverMarkup;
    document.body.appendChild(container);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let root: ReturnType<typeof hydrateRoot> | undefined;

    try {
      await act(async () => {
        root = hydrateRoot(container, <TemplateCategoryGrid {...props} />);
      });

      const hydrationOutput = consoleError.mock.calls.flat().join(" ");
      expect(hydrationOutput).not.toMatch(
        /hydrated[\s\S]*did(?:n't| not) match/i,
      );
      expect(
        screen
          .getByRole("button", { name: "Drag Door" })
          .getAttribute("aria-describedby"),
      ).toBe("template-category-grid");
    } finally {
      if (root) {
        await act(async () => root?.unmount());
      }
      consoleError.mockRestore();
      container.remove();
    }
  });

  it("enters create mode from the add category tile", () => {
    const props = renderGrid();

    fireEvent.click(screen.getByRole("button", { name: /Add category/i }));

    expect(props.onStartCreate).toHaveBeenCalledTimes(1);
  });

  it("names a new Category in its tile: Escape leaves nothing behind", () => {
    const props = renderGrid({ creating: true, typeName: "" });

    const field = screen.getByRole("textbox", { name: "New category name" });
    fireEvent.change(field, { target: { value: "Switch" } });
    expect(props.onTypeNameChange).toHaveBeenCalledWith("Switch");
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.blur(field);
    expect(props.onCancelCreate).toHaveBeenCalledTimes(1);
    expect(props.onCreate).not.toHaveBeenCalled();
  });

  it("creates once from Enter, and from leaving the field", () => {
    const props = renderGrid({ creating: true, typeName: "Switch" });
    const field = screen.getByRole("textbox", { name: "New category name" });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.blur(field);
    expect(props.onCreate).toHaveBeenCalledTimes(1);

    cleanup();
    const left = renderGrid({ creating: true, typeName: "Switch" });
    fireEvent.blur(screen.getByRole("textbox", { name: "New category name" }));
    expect(left.onCreate).toHaveBeenCalledTimes(1);

    cleanup();
    const empty = renderGrid({ creating: true, typeName: " " });
    fireEvent.blur(screen.getByRole("textbox", { name: "New category name" }));
    expect(empty.onCancelCreate).toHaveBeenCalledTimes(1);
    expect(empty.onCreate).not.toHaveBeenCalled();
  });

  it("supports category select mode and bulk actions", () => {
    const onStartSelect = vi.fn();
    const onToggleCategory = vi.fn();
    const onSelectAll = vi.fn();
    const onDuplicateSelected = vi.fn();
    const onMoveSelected = vi.fn();
    const onCopySelected = vi.fn();
    const onShareSelected = vi.fn();
    const onDeleteSelected = vi.fn();
    const baseProps: Parameters<typeof TemplateCategoryGrid>[0] = {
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
      selectMode: false,
      selectedNodeTypeIds: [],
      onStartSelect,
      onToggleCategory,
      onSelectAll,
      onDuplicateSelected,
      onMoveSelected,
      onCopySelected,
      onShareSelected,
      onDeleteSelected,
    };
    const { rerender } = render(<TemplateCategoryGrid {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(onStartSelect).toHaveBeenCalledTimes(1);

    rerender(
      <TemplateCategoryGrid
        {...{
          ...baseProps,
          selectMode: true,
          selectedNodeTypeIds: ["window"],
        }}
      />,
    );

    // The tile itself is the one checkbox: one tab stop per Category.
    const doorCheckbox = screen.getByRole("checkbox", { name: "Select Door" });
    const windowCheckbox = screen.getByRole("checkbox", { name: "Select Window" });
    expect(doorCheckbox.getAttribute("aria-checked")).toBe("false");
    expect(windowCheckbox.getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Drag Door" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Drag Window" })).toBeTruthy();

    fireEvent.click(doorCheckbox);
    expect(onToggleCategory).toHaveBeenCalledWith("door");

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Select none" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(onDuplicateSelected).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    expect(onMoveSelected).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(onCopySelected).toHaveBeenCalledTimes(1);
    const shareButton = screen.getByRole("button", { name: "Share" });
    expect(shareButton.textContent).toBe("");
    fireEvent.click(shareButton);
    expect(onShareSelected).toHaveBeenCalledTimes(1);
    const deleteButton = screen.getByRole("button", { name: "Delete" });
    expect(deleteButton.textContent).toBe("");
    fireEvent.click(deleteButton);
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);
  });

  it("confines sortable drag transforms to the category grid bounds", () => {
    const element = {
      getBoundingClientRect: () => rect({ left: 100, top: 200, width: 400, height: 220 }),
    } as HTMLElement;
    const modifier = restrictToElement(element);

    const transformed = modifier({
      activatorEvent: null,
      active: null,
      activeNodeRect: rect({ left: 150, top: 230, width: 180, height: 58 }),
      draggingNodeRect: null,
      containerNodeRect: null,
      over: null,
      overlayNodeRect: null,
      scrollableAncestors: [],
      scrollableAncestorRects: [],
      transform: { x: -200, y: 400, scaleX: 1, scaleY: 1 },
      windowRect: null,
    });

    expect(transformed).toEqual({ x: -50, y: 132, scaleX: 1, scaleY: 1 });
  });
});
