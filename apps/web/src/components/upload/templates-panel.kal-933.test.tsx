// @vitest-environment jsdom
// KAL-933: Walkthru's Templates tab edits templates as Survey's does: unsaved
// Node look edits are never dropped, rows and tiles have menus, Categories
// rename on their tile, the description edits in place, and a template
// someone else owns is read only.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

const mocks = vi.hoisted(() => ({
  createTemplateAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  deleteTemplateNodeTypesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  duplicateTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: vi.fn(),
  updateTemplateAction: vi.fn(),
  updateTemplateNodeTypeAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/actions/template-actions", () => ({
  acceptTemplateLibraryShareAction: vi.fn(),
  copyTemplateNodeTypesAction: vi.fn(),
  createTemplateAction: mocks.createTemplateAction,
  createTemplateNodeTypeAction: vi.fn(),
  deleteTemplateNodeTypesAction: mocks.deleteTemplateNodeTypesAction,
  deleteTemplatesAction: mocks.deleteTemplatesAction,
  duplicateTemplateNodeTypesAction: mocks.duplicateTemplateNodeTypesAction,
  duplicateTemplatesAction: mocks.duplicateTemplatesAction,
  listTemplateLibrarySharesAction: vi.fn(async () => ({ ok: true, shares: [] })),
  moveTemplateNodeTypesAction: vi.fn(),
  reorderTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: mocks.shareTemplateLibraryItemAction,
  updateTemplateAction: mocks.updateTemplateAction,
  updateTemplateNodeTypeAction: mocks.updateTemplateNodeTypeAction,
}));

import { TemplatesPanel } from "./templates-panel";

function nodeType(id: string, name: string, templateId = "tpl-1"): NodeTypeRecord {
  return {
    id,
    template_id: templateId,
    walkthrough_id: null,
    name,
    color: "#2563eb",
    fill_color: "#ffffff",
    text_color: "#111111",
    glyph: name.slice(0, 1),
    icon_storage_path: null,
    iconSignedUrl: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
  };
}

function template(
  id: string,
  name: string,
  nodeTypes: NodeTypeRecord[],
  ownerId: string | null = "me",
): TemplateRecord {
  return { id, name, description: null, owner_id: ownerId, nodeTypes };
}

const security = template("tpl-1", "Security", [
  nodeType("cam", "Camera"),
  nodeType("door", "Door"),
]);
const lighting = template("tpl-2", "Lighting", [nodeType("lamp", "Lamp", "tpl-2")]);

function desktop() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("min-width: 768px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function categoryTile(name: string) {
  const tile = screen
    .getAllByRole("button", { name: new RegExp(`${name}$`) })
    .find((button) => !button.hasAttribute("aria-label"));
  if (!tile) throw new Error(`No tile for ${name}`);
  return tile;
}

function glyphField() {
  const field = within(screen.getByTestId("template-appearance-card"))
    .getAllByRole("textbox")
    .find((input) => input.getAttribute("maxlength") === "2");
  if (!field) throw new Error("No glyph field");
  return field;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("TemplatesPanel template editing (KAL-933)", () => {
  beforeEach(() => {
    desktop();
    window.localStorage.clear();
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.updateTemplateNodeTypeAction.mockResolvedValue({ ok: true });
    mocks.updateTemplateAction.mockResolvedValue({ ok: true });
    mocks.duplicateTemplatesAction.mockResolvedValue({ ok: true, duplicated: 1 });
    mocks.deleteTemplatesAction.mockResolvedValue({ ok: true, deleted: 1 });
    mocks.duplicateTemplateNodeTypesAction.mockResolvedValue({ ok: true, duplicated: 1 });
    mocks.deleteTemplateNodeTypesAction.mockResolvedValue({ ok: true, deleted: 1 });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe("unsaved Node look edits", () => {
    it("asks before leaving a Category, and Cancel stays on it", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      fireEvent.click(categoryTile("Door"));
      const dialog = await screen.findByRole("alertdialog", { name: "Save changes to this Node look?" });
      expect(within(dialog).getByRole("button", { name: "Save" })).toBeTruthy();
      expect(within(dialog).getByRole("button", { name: "Discard" })).toBeTruthy();

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await flush();
      expect(categoryTile("Camera").getAttribute("aria-current")).toBe("true");
      expect((glyphField() as HTMLInputElement).value).toBe("Q");
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();
    });

    it("Discard drops the edits and moves on", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      fireEvent.click(categoryTile("Door"));
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
      await flush();

      expect(categoryTile("Door").getAttribute("aria-current")).toBe("true");
      await waitFor(() => expect((glyphField() as HTMLInputElement).value).toBe("D"));
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();
    });

    it("Save keeps the edits, then moves on", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      // Leaving the template asks too.
      fireEvent.click(screen.getByRole("button", { name: /^Lighting/ }));
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
      await flush();

      await waitFor(() => {
        expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(
          expect.objectContaining({ nodeTypeId: "cam", glyph: "Q" }),
        );
      });
      expect(screen.getByRole("heading", { level: 2, name: "Lighting" })).toBeTruthy();
    });

    it("moves at once when nothing is unsaved", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.click(categoryTile("Door"));
      await flush();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(categoryTile("Door").getAttribute("aria-current")).toBe("true");
    });
  });

  describe("row and tile menus", () => {
    it("opens a template's menu from its ⋯ or a right-click, and acts on that one template", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" accountPlan="pro" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More for Lighting" }));
      const menu = screen.getByRole("menu", { name: "Actions for Lighting" });
      expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual([
        "Rename…",
        "Duplicate",
        "Share…",
        "Delete…",
      ]);
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Duplicate" }));
      await waitFor(() => expect(mocks.duplicateTemplatesAction).toHaveBeenCalledWith(["tpl-2"]));

      fireEvent.contextMenu(screen.getByRole("button", { name: /^Lighting/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete…" }));
      const confirm = await screen.findByRole("alertdialog", { name: "Delete this template?" });
      fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(mocks.deleteTemplatesAction).toHaveBeenCalledWith(["tpl-2"]));
    });

    it("Rename… on another template's row opens it with its name ready to type", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More for Lighting" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Rename…" }));
      await flush();

      const field = screen.getByDisplayValue("Lighting");
      expect(document.activeElement).toBe(field);
    });

    it("renames a Category on its tile and refuses an empty name out loud", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More for Door" }));
      const menu = screen.getByRole("menu", { name: "Actions for Door" });
      expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual([
        "Rename…",
        "Duplicate",
        "Copy/Move…",
        "Share…",
        "Delete…",
      ]);
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Rename…" }));

      const field = screen.getByRole("textbox", { name: "Category name" });
      fireEvent.change(field, { target: { value: "   " } });
      fireEvent.keyDown(field, { key: "Enter" });
      expect(screen.getByText("Can’t be empty — type a name.").getAttribute("role")).toBe("status");
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();

      fireEvent.change(field, { target: { value: "Entry door" } });
      fireEvent.keyDown(field, { key: "Enter" });
      await waitFor(() => {
        expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith({
          nodeTypeId: "door",
          name: "Entry door",
        });
      });
      expect(categoryTile("Entry door")).toBeTruthy();
    });

    it("double-click on a tile renames it, and leaving it blank keeps the old name", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();

      // An earlier test's menu or dialog closed on a click a moment ago;
      // its guard against a double-click's second click (swallowTrailingClicks)
      // is over by the time a person double-clicks again.
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now + 1000);
      fireEvent.doubleClick(categoryTile("Door"));
      clock.mockRestore();
      await flush();
      const field = screen.getByRole("textbox", { name: "Category name" });
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.blur(field);
      await flush();

      expect(screen.queryByRole("textbox", { name: "Category name" })).toBeNull();
      expect(categoryTile("Door")).toBeTruthy();
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();
    });

    it("says why Copy/Move can't run with no other template of one's own", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More for Camera" }));
      const copyMove = screen.getByRole("menuitem", { name: "Copy/Move…" });
      expect(copyMove.getAttribute("aria-disabled")).toBe("true");
      expect(copyMove.getAttribute("data-tip")).toBe("Make another template first.");
    });
  });

  describe("description", () => {
    it("edits the description in the header and saves it", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "Add a description" }));
      const field = screen.getByRole("textbox", { name: "Template description" });
      fireEvent.change(field, { target: { value: "Cameras and doors" } });
      fireEvent.keyDown(field, { key: "Enter" });

      await waitFor(() => {
        expect(mocks.updateTemplateAction).toHaveBeenCalledWith({
          templateId: "tpl-1",
          description: "Cameras and doors",
        });
      });
      expect(screen.getByRole("button", { name: "Cameras and doors" })).toBeTruthy();
    });

    it("can give a new template a description as it is made", async () => {
      mocks.createTemplateAction.mockResolvedValue({ ok: true, templateId: "tpl-new" });
      render(<TemplatesPanel templates={[security]} userId="me" accountPlan="pro" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "New template" }));
      fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), { target: { value: "Fire" } });
      fireEvent.change(screen.getByPlaceholderText("What this template is for"), {
        target: { value: "Alarms" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Create" }));

      await waitFor(() => {
        expect(mocks.createTemplateAction).toHaveBeenCalledWith({ name: "Fire", description: "Alarms" });
      });
    });
  });

  describe("a template someone else owns", () => {
    const shared = template("tpl-co", "Company kit", [nodeType("co-cam", "Camera", "tpl-co")], "boss");

    it("reads only, with a Shared badge, and its menu says why each action is off", async () => {
      render(<TemplatesPanel templates={[shared]} userId="me" />);
      await flush();

      const editor = screen.getByTestId("template-editor-section");
      expect(within(editor).getByText("Shared")).toBeTruthy();
      expect(within(editor).queryByRole("button", { name: "Rename template" })).toBeNull();
      expect(within(editor).queryByRole("button", { name: "Add a description" })).toBeNull();
      expect(within(editor).queryByRole("button", { name: /Add category/ })).toBeNull();
      expect(within(editor).queryByRole("button", { name: "Select" })).toBeNull();
      expect(within(editor).queryByRole("button", { name: "Drag Camera" })).toBeNull();
      expect(within(editor).queryByRole("button", { name: "More for Camera" })).toBeNull();

      const look = screen.getByTestId("template-appearance-card");
      expect(within(look).getByText(/Only its owner can change how its Nodes look/)).toBeTruthy();
      expect(within(look).queryByRole("button", { name: "Save" })).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "More for Company kit" }));
      const rows = screen.getAllByRole("menuitem");
      expect(rows.every((row) => row.getAttribute("aria-disabled") === "true")).toBe(true);
      expect(screen.getByRole("menuitem", { name: "Delete…" }).getAttribute("data-tip")).toBe(
        "Only the template owner can delete this template.",
      );
    });
  });

  describe("empty states", () => {
    it("offers one New template when there are no templates", async () => {
      render(<TemplatesPanel templates={[]} userId="me" accountPlan="pro" />);
      await flush();

      expect(screen.getByText("No templates yet")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: "New template" })).toHaveLength(1);
      expect(screen.getByText("Your first template opens here")).toBeTruthy();
    });

    it("says a template has no Categories yet, and names its add field", async () => {
      render(<TemplatesPanel templates={[template("tpl-e", "Empty", [])]} userId="me" />);
      await flush();

      expect(screen.getByText("No categories yet.")).toBeTruthy();
      expect(within(screen.getByTestId("template-appearance-card")).getByText(/Pick a category, or add one/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /Add category/ }));
      const field = screen.getByRole("textbox", { name: "New category name" });
      expect(field.getAttribute("placeholder")).toBe("Category name");
    });
  });
});
