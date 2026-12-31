// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TemplateListSidebar, TemplateSelectBar } from "./template-navigation";
import { TemplateCategoryGrid } from "./template-category-grid";
import {
  MoreButton,
  TemplateItemMenu,
  menuStateFrom,
  type TemplateItemMenuItem,
  type TemplateItemMenuState,
} from "./template-item-menu";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

/**
 * KAL-931: Templates acts as Home does. Its Select bars are Home's
 * SelectModeBar (Done where Select was, All/None, icon actions with reasons,
 * More on a phone), and its row menus are Home's HomeRowMenu (keyboard,
 * focus back to the ⋯, a second ⋯ press shuts it, an off row says why).
 */

function nodeType(id: string, name: string): NodeTypeRecord {
  return {
    id,
    template_id: "t1",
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

const templates: TemplateRecord[] = [
  { id: "t1", name: "Electrical", description: "", nodeTypes: [nodeType("a", "Door")] },
  { id: "t2", name: "Lighting", description: "", nodeTypes: [] },
];

afterEach(cleanup);

describe("Templates' Select bars are Home's, behind Survey's section toggle", () => {
  it("draws Survey's grip on every Category tile, in Select too", () => {
    render(
      <TemplateCategoryGrid
        nodeTypes={[nodeType("a", "Door"), nodeType("b", "Window")]}
        selectedTypeId={null}
        creating={false}
        typeName=""
        pending={false}
        selectMode
        selectedNodeTypeIds={[]}
        onSelectType={vi.fn()}
        onStartCreate={vi.fn()}
        onTypeNameChange={vi.fn()}
        onCancelCreate={vi.fn()}
        onCreate={vi.fn()}
        onStartSelect={vi.fn()}
        onExitSelect={vi.fn()}
        onSelectAll={vi.fn()}
      />,
    );
    const grip = screen.getByRole("button", { name: "Drag Door" });
    expect(grip.style.cursor).toBe("grab");
    expect(grip.querySelectorAll("circle")).toHaveLength(6);
    expect(grip.className).toContain("h-7 w-6");
  });

  it("puts Done where Select was, first in the head, as Survey's Templates", () => {
    render(
      <TemplateListSidebar
        templates={templates}
        selectedTemplateId="t1"
        onSelectTemplate={vi.fn()}
        selectMode
        selectedTemplateIds={["t1"]}
        onStartSelect={vi.fn()}
        onExitSelect={vi.fn()}
        selectBar={<TemplateSelectBar count={1} total={templates.length} />}
      />,
    );
    const bar = screen.getByTestId("template-select-bar");
    expect(bar.getAttribute("role")).toBe("toolbar");
    const done = screen.getByTestId("template-select-toggle");
    // Survey's section-head toggle: an icon named Done (editListDone).
    expect(done.getAttribute("aria-label")).toBe("Done");
    expect(done.getAttribute("aria-pressed")).toBe("true");
    expect(done.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Icon actions: their words are their names, none written out.
    for (const name of ["Duplicate", "Share", "Delete"]) {
      expect(within(bar).getByRole("button", { name }).textContent).toBe("");
    }
  });

  it("puts Done first on a phone and folds the rest into More", () => {
    render(
      <TemplateCategoryGrid
        nodeTypes={[nodeType("a", "Door"), nodeType("b", "Window")]}
        selectedTypeId={null}
        creating={false}
        typeName=""
        pending={false}
        phone
        selectMode
        selectedNodeTypeIds={["a"]}
        onSelectType={vi.fn()}
        onStartCreate={vi.fn()}
        onTypeNameChange={vi.fn()}
        onCancelCreate={vi.fn()}
        onCreate={vi.fn()}
        onStartSelect={vi.fn()}
        onExitSelect={vi.fn()}
        onSelectAll={vi.fn()}
      />,
    );
    const bar = screen.getByTestId("category-select-bar");
    const done = screen.getByTestId("category-select-toggle");
    expect(done.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(bar).getByTestId("select-count").textContent).toBe("1 selected");
    expect(within(bar).getByRole("button", { name: "More actions" })).toBeTruthy();
    expect(within(bar).queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("says why an action can't run instead of running it", () => {
    const onExplain = vi.fn();
    const onMove = vi.fn();
    render(
      <TemplateCategoryGrid
        nodeTypes={[nodeType("a", "Door")]}
        selectedTypeId={null}
        creating={false}
        typeName=""
        pending={false}
        selectMode
        selectedNodeTypeIds={["a"]}
        moveCopyDisabledReason="Make another template first."
        onMoveSelected={onMove}
        onExplain={onExplain}
        onSelectType={vi.fn()}
        onStartCreate={vi.fn()}
        onTypeNameChange={vi.fn()}
        onCancelCreate={vi.fn()}
        onCreate={vi.fn()}
        onStartSelect={vi.fn()}
        onExitSelect={vi.fn()}
        onSelectAll={vi.fn()}
      />,
    );
    const move = screen.getByRole("button", { name: "Move" });
    expect(move.getAttribute("aria-disabled")).toBe("true");
    expect(move.getAttribute("data-tip")).toBe("Make another template first.");
    fireEvent.click(move);
    expect(onMove).not.toHaveBeenCalled();
    expect(onExplain).toHaveBeenCalledWith("Make another template first.");
  });
});

const ITEMS: TemplateItemMenuItem[] = [
  { action: "rename", label: "Rename" },
  { action: "duplicate", label: "Duplicate", disabledReason: "Free plan limit reached." },
  { action: "share", label: "Share" },
  { action: "delete", label: "Delete" },
];

function MenuHarness({ onAction, onExplain }: { onAction: (a: string) => void; onExplain: (r: string) => void }) {
  const [menu, setMenu] = useState<TemplateItemMenuState | null>(null);
  return (
    <>
      <MoreButton
        menuId="t1"
        label="More actions for Electrical"
        open={menu !== null}
        onOpen={(event) => {
          const next = menuStateFrom("t1", event);
          setMenu((open) => (open ? null : next));
        }}
      />
      <TemplateItemMenu
        menu={menu}
        label="Actions for Electrical"
        items={ITEMS}
        onAction={(action) => onAction(action)}
        onClose={() => setMenu(null)}
        onExplain={onExplain}
      />
    </>
  );
}

describe("Templates' row menu is Home's", () => {
  it("lets a row place its own dots: never two placings on one button", () => {
    render(<>
      <MoreButton label="Placed" open={false} onOpen={vi.fn()} className="absolute right-4" />
      <MoreButton label="In line" open={false} onOpen={vi.fn()} />
    </>);
    expect(screen.getByRole("button", { name: "Placed" }).classList.contains("relative")).toBe(false);
    expect(screen.getByRole("button", { name: "In line" }).classList.contains("relative")).toBe(true);
  });

  it("moves with the arrows, closes on Escape and gives focus back to its ⋯", () => {
    render(<MenuHarness onAction={vi.fn()} onExplain={vi.fn()} />);
    const more = screen.getByRole("button", { name: "More actions for Electrical" });
    more.focus();
    fireEvent.click(more);
    const menu = screen.getByRole("menu", { name: "Actions for Electrical" });
    // Opened with the mouse, no row is lit; the arrow goes to the first that
    // can run, and skips the off one.
    expect(document.activeElement).toBe(menu);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toContain("Rename");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toContain("Share");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("shuts on a second press of its ⋯", () => {
    render(<MenuHarness onAction={vi.fn()} onExplain={vi.fn()} />);
    const more = screen.getByRole("button", { name: "More actions for Electrical" });
    fireEvent.click(more);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(more);
    // The press on its own ⋯ is not an outside press.
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.click(more);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("explains an off row on a tap, and runs a live one", () => {
    const onAction = vi.fn();
    const onExplain = vi.fn();
    render(<MenuHarness onAction={onAction} onExplain={onExplain} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions for Electrical" }));
    const duplicate = screen.getByRole("menuitem", { name: "Duplicate" });
    expect(duplicate.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(duplicate);
    expect(onExplain).toHaveBeenCalledWith("Free plan limit reached.");
    expect(onAction).not.toHaveBeenCalled();
    const remove = screen.getByRole("menuitem", { name: "Delete" });
    expect(remove.getAttribute("data-danger")).toBe("true");
    act(() => {
      fireEvent.click(remove);
    });
    expect(onAction).toHaveBeenCalledWith("delete");
  });

  it("shows the suite's focus ring on a row, never the selected fill", () => {
    render(<MenuHarness onAction={vi.fn()} onExplain={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions for Electrical" }));
    for (const row of screen.getAllByRole("menuitem")) {
      expect(row.className).not.toMatch(/focus-visible:bg-/);
      expect(row.className).not.toMatch(/focus:outline-none/);
    }
  });
});
