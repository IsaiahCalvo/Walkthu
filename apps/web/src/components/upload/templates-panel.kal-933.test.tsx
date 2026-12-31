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
  restoreTemplatesAction: vi.fn(),
  restoreTemplateCategoriesAction: vi.fn(),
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

vi.mock("@/app/actions/template-archive-actions", () => ({
  restoreTemplatesAction: mocks.restoreTemplatesAction,
  restoreTemplateCategoriesAction: mocks.restoreTemplateCategoriesAction,
}));

import { TemplatesPanel } from "./templates-panel";
import { stubPhoneMedia } from "@/test/phone-media";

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
  stubPhoneMedia(false);
}

/** A Category row's own button (not its handle, arrow, name or ⋯). */
const categoryTile = (name: string) =>
  within(screen.getByTestId("template-editor-section")).getByRole("button", { name });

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
    mocks.restoreTemplatesAction.mockResolvedValue({ ok: true });
    mocks.restoreTemplateCategoriesAction.mockResolvedValue({ ok: true });
    mocks.duplicateTemplateNodeTypesAction.mockResolvedValue({ ok: true, duplicated: 1 });
    mocks.deleteTemplateNodeTypesAction.mockResolvedValue({ ok: true, deleted: 1 });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe("Node look edits save by themselves on leaving (Survey KAL-461)", () => {
    it("saves on picking another Category, with no question", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      fireEvent.click(categoryTile("Door"));
      await flush();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await waitFor(() => {
        expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(
          expect.objectContaining({ nodeTypeId: "cam", glyph: "Q" }),
        );
      });
      expect(categoryTile("Door").getAttribute("aria-current")).toBe("true");
      await waitFor(() => expect((glyphField() as HTMLInputElement).value).toBe("D"));
    });

    it("saves on opening another template", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      fireEvent.click(screen.getByRole("button", { name: /^Lighting/ }));
      await waitFor(() => {
        expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(
          expect.objectContaining({ nodeTypeId: "cam", glyph: "Q" }),
        );
      });
      expect(screen.getByRole("heading", { level: 2, name: "Lighting" })).toBeTruthy();
    });

    it("saves when the page goes to the background, and when it closes", async () => {
      const view = render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      visibility.mockRestore();
      await waitFor(() => expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledTimes(1));

      fireEvent.change(glyphField(), { target: { value: "Z" } });
      await flush();
      view.unmount();
      await waitFor(() => {
        expect(mocks.updateTemplateNodeTypeAction).toHaveBeenLastCalledWith(
          expect.objectContaining({ nodeTypeId: "cam", glyph: "Z" }),
        );
      });
    });

    it("puts the look in the outbox at once on leaving, saves it once, and asks no Leave site? (KAL-931 D7)", async () => {
      window.localStorage.clear();
      mocks.updateTemplateNodeTypeAction.mockClear();
      const view = render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });
      await flush();

      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      visibility.mockRestore();
      // Written before the page could go: this device keeps it.
      const kept = JSON.parse(window.localStorage.getItem("walkthru:pending-template-edits") ?? "[]");
      expect(kept).toEqual([expect.objectContaining({ kind: "category", id: "cam", fields: expect.objectContaining({ glyph: "Q" }) })]);

      window.dispatchEvent(new Event("pagehide"));
      const unload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(false);
      view.unmount();
      await waitFor(() => expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledTimes(1));
      expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(expect.objectContaining({ nodeTypeId: "cam", glyph: "Q" }));
      await waitFor(() => expect(window.localStorage.getItem("walkthru:pending-template-edits")).toBeNull());
    });

    it("keeps the edits when the save is refused, says so, and shows them again", async () => {
      mocks.updateTemplateNodeTypeAction.mockResolvedValueOnce({ ok: false, reason: "Not allowed." });
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.change(glyphField(), { target: { value: "Q" } });

      fireEvent.click(categoryTile("Door"));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("Couldn\u2019t save how Camera Nodes look: Not allowed.");
      expect(alert.textContent).toContain("Your changes are kept");

      fireEvent.click(categoryTile("Camera"));
      await waitFor(() => expect((glyphField() as HTMLInputElement).value).toBe("Q"));
    });

    it("moves at once when nothing is unsaved", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.click(categoryTile("Door"));
      await flush();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(categoryTile("Door").getAttribute("aria-current")).toBe("true");
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();
    });
  });

  describe("Select", () => {
    const fire = template("tpl-3", "Fire", [nodeType("bell", "Bell", "tpl-3")]);
    const list = () => within(screen.getByRole("complementary", { name: "Template list" }));

    it("All ticks only the rows the search shows, flips to None, and acts only on those", async () => {
      render(<TemplatesPanel templates={[security, lighting, fire]} userId="me" accountPlan="pro" />);
      await flush();

      fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "t" } });
      // "Security" and "Lighting" show; "Fire" is hidden.
      fireEvent.click(list().getByRole("button", { name: "Select" }));
      fireEvent.click(list().getByRole("button", { name: "Select all" }));
      expect(list().getByRole("button", { name: "Select none" })).toBeTruthy();

      fireEvent.click(list().getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(mocks.deleteTemplatesAction).toHaveBeenCalledWith(["tpl-1", "tpl-2"]));
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("None unticks the shown rows", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" accountPlan="pro" />);
      await flush();
      fireEvent.click(list().getByRole("button", { name: "Select" }));
      fireEvent.click(list().getByRole("button", { name: "Select all" }));
      fireEvent.click(list().getByRole("button", { name: "Select none" }));
      expect(list().getByRole("button", { name: "Select all" })).toBeTruthy();
      expect(list().getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBe("true");
    });

    it("never ticks a shared template, and a tap on one says why", async () => {
      const shared = template("tpl-co", "Company kit", [], "boss");
      render(<TemplatesPanel templates={[security, shared]} userId="me" accountPlan="pro" />);
      await flush();
      fireEvent.click(list().getByRole("button", { name: "Select" }));
      const row = screen.getByRole("button", { name: /^Company kit/ });
      expect(row.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(row);
      expect(screen.getAllByTestId("home-toast").at(-1)?.textContent).toMatch(/Shared templates can.t be picked/);

      fireEvent.click(list().getByRole("button", { name: "Select all" }));
      fireEvent.click(list().getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(mocks.deleteTemplatesAction).toHaveBeenCalledWith(["tpl-1"]));
    });

    it("says how many weren't deleted and keeps the open template when the server skips it", async () => {
      mocks.deleteTemplatesAction.mockResolvedValue({ ok: true, deleted: 0, deletedIds: [] });
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      fireEvent.click(screen.getByRole("button", { name: "More actions for Security" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("1 shared template wasn\u2019t deleted. Only a template\u2019s owner can delete it.");
      // Home's error toast (KAL-931), not a hand-made line.
      expect(alert.getAttribute("data-testid")).toBe("home-toast");
      expect(screen.getByRole("heading", { level: 2, name: "Security" })).toBeTruthy();
    });
  });

  describe("row and tile menus", () => {
    it("opens a template's menu from its ⋯ or a right-click, and acts on that one template", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" accountPlan="pro" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More actions for Lighting" }));
      const menu = screen.getByRole("menu", { name: "Actions for Lighting" });
      expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual([
        "Rename",
        "Duplicate",
        "Share",
        "Delete",
      ]);
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Duplicate" }));
      await waitFor(() => expect(mocks.duplicateTemplatesAction).toHaveBeenCalledWith(["tpl-2"]));

      fireEvent.contextMenu(screen.getByRole("button", { name: /^Lighting/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await waitFor(() => expect(mocks.deleteTemplatesAction).toHaveBeenCalledWith(["tpl-2"]));
      // To Archive with Undo, no question first (KAL-1001).
      expect(screen.queryByRole("alertdialog")).toBeNull();
      const toast = (await screen.findAllByTestId("home-toast")).at(-1)!;
      expect(toast.textContent).toBe("Template moved to ArchiveUndo");
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(mocks.restoreTemplatesAction).toHaveBeenCalledWith(["tpl-2"]));
      await waitFor(() =>
        expect(within(screen.getByRole("complementary", { name: "Template list" })).getByRole("button", { name: /^Lighting/ })).toBeTruthy(),
      );
    });

    it("shuts on a second click of its ⋯, on Tab, and moves with Home and End", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" accountPlan="pro" />);
      await flush();
      const more = screen.getByRole("button", { name: "More actions for Lighting" });

      fireEvent.click(more);
      expect(screen.getByRole("menu")).toBeTruthy();
      fireEvent.pointerDown(more);
      fireEvent.click(more);
      expect(screen.queryByRole("menu")).toBeNull();

      fireEvent.click(more);
      const menu = screen.getByRole("menu");
      fireEvent.keyDown(menu, { key: "End" });
      expect(document.activeElement?.textContent).toBe("Delete");
      fireEvent.keyDown(menu, { key: "Home" });
      expect(document.activeElement?.textContent).toBe("Rename");
      fireEvent.keyDown(menu, { key: "Tab" });
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("Rename on another template's row opens it with its name ready to type", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More actions for Lighting" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
      await flush();

      const field = screen.getByDisplayValue("Lighting");
      expect(document.activeElement).toBe(field);
    });

    it("renames a Category on its tile and refuses an empty name out loud", async () => {
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More actions for Door" }));
      const menu = screen.getByRole("menu", { name: "Actions for Door" });
      expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual([
        "Rename",
        "Duplicate",
        "Move",
        "Copy",
        "Share",
        "Delete",
      ]);
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Rename" }));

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

    it("a click on a Category's name renames it, and leaving it blank keeps the field open with its reason", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();

      // An earlier test's menu closed on a click a moment ago; its guard
      // against a double-click's second click (swallowTrailingClicks) is over
      // by the time a person clicks again.
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now + 1000);
      fireEvent.click(screen.getByRole("button", { name: "Rename Door" }));
      clock.mockRestore();
      await flush();
      const field = screen.getByRole("textbox", { name: "Category name" });
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.blur(field);
      await flush();

      // One rule for a template's and a Category's name: the field stays,
      // with the reason under it, and nothing is saved or lost.
      expect(screen.getByRole("textbox", { name: "Category name" })).toBeTruthy();
      expect(screen.getByText("Can\u2019t be empty \u2014 type a name.")).toBeTruthy();
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();
    });

    it("says why Move and Copy can't run with no other template of one's own, on a tap too", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More actions for Camera" }));
      const move = screen.getByRole("menuitem", { name: /^Move\b/ });
      expect(move.getAttribute("aria-disabled")).toBe("true");
      expect(move.getAttribute("data-tip")).toBe("Make another template first.");
      expect(document.getElementById(move.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
        "Make another template first.",
      );
      fireEvent.click(move);
      expect(screen.getAllByTestId("home-toast").at(-1)?.textContent).toBe("Make another template first.");
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("Move… opens one dialog set to Move, whose switch can turn it to Copy", async () => {
      const copy = vi.fn(async () => ({ ok: true as const, copied: 1 }));
      const actions = await import("@/app/actions/template-actions");
      vi.mocked(actions.copyTemplateNodeTypesAction).mockImplementation(copy);
      render(<TemplatesPanel templates={[security, lighting]} userId="me" />);
      await flush();

      fireEvent.click(screen.getByRole("button", { name: "More actions for Door" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Move" }));
      const dialog = screen.getByRole("dialog", { name: "Door" });
      expect(within(dialog).getByRole("radio", { name: "Move" }).getAttribute("aria-checked")).toBe("true");
      fireEvent.click(within(dialog).getByRole("radio", { name: "Copy" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Copy" }));
      await waitFor(() =>
        expect(copy).toHaveBeenCalledWith({ nodeTypeIds: ["door"], destinationTemplateId: "tpl-2" }),
      );
    });
  });

  describe("Category Types (KAL-1001)", () => {
    const typed = template("tpl-1", "Security", [
      { ...nodeType("cam", "Camera"), category_types: [{ id: "a", name: "Dome" }, { id: "b", name: "PTZ" }] },
      { ...nodeType("door", "Door"), category_types: [] },
    ]);

    it("opens a Category's Types from its arrow, and adds, renames and deletes one", async () => {
      render(<TemplatesPanel templates={[typed]} userId="me" />);
      await flush();
      const lastTypes = () => mocks.updateTemplateNodeTypeAction.mock.calls.at(-1)?.[0].categoryTypes.map((type: { name: string }) => type.name);
      expect(document.querySelectorAll("[data-category-type-count]")[0]!.textContent).toBe("2 types");
      expect(document.querySelectorAll("[data-category-type-count]")[1]!.textContent).toBe("0 types");
      fireEvent.click(screen.getByRole("button", { name: "Show the Types of Camera" }));
      expect(screen.getByRole("button", { name: "Hide the Types of Camera" }).getAttribute("aria-expanded")).toBe("true");

      const add = screen.getByRole("textbox", { name: "Add a Type to Camera" });
      fireEvent.change(add, { target: { value: " Bullet " } });
      fireEvent.submit(add.closest("form")!);
      await waitFor(() => expect(lastTypes()).toEqual(["Dome", "PTZ", "Bullet"]));

      // The same name twice is refused, in words, and nothing is saved.
      const calls = mocks.updateTemplateNodeTypeAction.mock.calls.length;
      fireEvent.change(add, { target: { value: "dome" } });
      fireEvent.submit(add.closest("form")!);
      await flush();
      expect(screen.getByText('"dome" is already a Type of this Category.')).toBeTruthy();
      expect(mocks.updateTemplateNodeTypeAction.mock.calls).toHaveLength(calls);

      const name = screen.getByRole("textbox", { name: "Type name, Dome" });
      fireEvent.change(name, { target: { value: "Mini dome" } });
      fireEvent.blur(name);
      await waitFor(() => expect(lastTypes()).toEqual(["Mini dome", "PTZ", "Bullet"]));

      fireEvent.click(screen.getByRole("button", { name: "Delete PTZ" }));
      await waitFor(() => expect(lastTypes()).toEqual(["Mini dome", "Bullet"]));
    });

    it("shows no arrow or count while the database can't hold Types", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      expect(screen.queryByRole("button", { name: /the Types of/ })).toBeNull();
      expect(document.querySelector("[data-category-type-count]")).toBeNull();
    });

    it("deletes a Category with Undo", async () => {
      render(<TemplatesPanel templates={[typed]} userId="me" />);
      await flush();
      fireEvent.click(screen.getByRole("button", { name: "More actions for Door" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await waitFor(() => expect(mocks.deleteTemplateNodeTypesAction).toHaveBeenCalledWith(["door"]));
      const toast = (await screen.findAllByTestId("home-toast")).at(-1)!;
      expect(toast.textContent).toBe("Deleted “Door”Undo");
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(mocks.restoreTemplateCategoriesAction).toHaveBeenCalledWith({ templateId: "tpl-1", ids: ["door"] }));
    });
  });

  describe("Cancel and Save by the count (KAL-1001)", () => {
    it("show only while a look has edits; Cancel drops them, Save saves them", async () => {
      render(<TemplatesPanel templates={[security]} userId="me" />);
      await flush();
      expect(screen.queryByTestId("template-look-edits")).toBeNull();
      fireEvent.change(glyphField(), { target: { value: "Q" } });
      fireEvent.click(within(screen.getByTestId("template-look-edits")).getByRole("button", { name: "Cancel" }));
      await flush();
      expect((glyphField() as HTMLInputElement).value).toBe("C");
      expect(mocks.updateTemplateNodeTypeAction).not.toHaveBeenCalled();

      fireEvent.change(glyphField(), { target: { value: "Q" } });
      fireEvent.click(within(screen.getByTestId("template-look-edits")).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(expect.objectContaining({ nodeTypeId: "cam", glyph: "Q" })));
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
      expect(within(editor).queryByRole("button", { name: "More actions for Camera" })).toBeNull();

      const look = screen.getByTestId("template-appearance-card");
      expect(within(look).getByText(/Only its owner can change how its Nodes look/)).toBeTruthy();
      expect(within(look).queryByRole("button", { name: "Save" })).toBeNull();

      // The look's sections still open, so their colours can be read.
      const ring = within(look).getByRole("button", { name: /Ring/ }) as HTMLButtonElement;
      expect(ring.disabled).toBe(false);
      expect((glyphField() as HTMLInputElement).disabled).toBe(true);

      // A tap on the badge says why.
      fireEvent.click(within(editor).getByRole("button", { name: /^Shared/ }));
      expect(screen.getAllByTestId("home-toast").at(-1)?.textContent).toBe(
        "Shared with you. Only its owner can change it.",
      );

      fireEvent.click(screen.getByRole("button", { name: "More actions for Company kit" }));
      const rows = screen.getAllByRole("menuitem");
      // Duplicate makes one's own copy (Survey); the rest are the owner's.
      expect(screen.getByRole("menuitem", { name: "Duplicate" }).getAttribute("aria-disabled")).toBeNull();
      expect(
        rows.filter((row) => row.textContent !== "Duplicate").every((row) => row.getAttribute("aria-disabled") === "true"),
      ).toBe(true);
      expect(screen.getByRole("menuitem", { name: /^Delete/ }).getAttribute("data-tip")).toBe(
        "Only the template owner can delete this template.",
      );
    });
  });

  describe("empty states", () => {
    it("says so once, in the open pane, with the list left quiet, as Survey", async () => {
      render(<TemplatesPanel templates={[]} userId="me" accountPlan="pro" />);
      await flush();

      expect(screen.getByText("No templates yet")).toBeTruthy();
      expect(within(screen.getByTestId("template-editor-section")).getByRole("button", { name: "New template" })).toBeTruthy();
      expect(screen.getByTestId("template-list-rows").textContent).toBe("");
    });

    it("says a template has no Categories yet, and names its add field", async () => {
      render(<TemplatesPanel templates={[template("tpl-e", "Empty", [])]} userId="me" />);
      await flush();

      expect(screen.getByText("No categories yet. Add one to set how its Nodes look.")).toBeTruthy();
      expect(within(screen.getByTestId("template-appearance-card")).getByText(/Pick a category, or add one/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /Add category/ }));
      const field = screen.getByRole("textbox", { name: "New category name" });
      expect(field.getAttribute("placeholder")).toBe("Category name");
    });
  });
});
