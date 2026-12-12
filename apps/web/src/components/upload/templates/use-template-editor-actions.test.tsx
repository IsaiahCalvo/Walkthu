// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { useTemplateEditorActions } from "./use-template-editor-actions";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  acceptTemplateLibraryShareAction: vi.fn(),
  copyTemplateNodeTypesAction: vi.fn(),
  createTemplateAction: vi.fn(),
  createTemplateNodeTypeAction: vi.fn(),
  deleteTemplateNodeTypesAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  duplicateTemplateNodeTypesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  listTemplateLibrarySharesAction: vi.fn(),
  moveTemplateNodeTypesAction: vi.fn(),
  reorderTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: vi.fn(),
  updateTemplateAction: vi.fn(),
  updateTemplateNodeTypeAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/app/actions/template-actions", () => ({
  acceptTemplateLibraryShareAction: mocks.acceptTemplateLibraryShareAction,
  copyTemplateNodeTypesAction: mocks.copyTemplateNodeTypesAction,
  createTemplateAction: mocks.createTemplateAction,
  createTemplateNodeTypeAction: mocks.createTemplateNodeTypeAction,
  deleteTemplateNodeTypesAction: mocks.deleteTemplateNodeTypesAction,
  deleteTemplatesAction: mocks.deleteTemplatesAction,
  duplicateTemplateNodeTypesAction: mocks.duplicateTemplateNodeTypesAction,
  duplicateTemplatesAction: mocks.duplicateTemplatesAction,
  listTemplateLibrarySharesAction: mocks.listTemplateLibrarySharesAction,
  moveTemplateNodeTypesAction: mocks.moveTemplateNodeTypesAction,
  reorderTemplateNodeTypesAction: mocks.reorderTemplateNodeTypesAction,
  shareTemplateLibraryItemAction: mocks.shareTemplateLibraryItemAction,
  updateTemplateAction: mocks.updateTemplateAction,
  updateTemplateNodeTypeAction: mocks.updateTemplateNodeTypeAction,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve;
  });
  return { promise, resolve };
}

function nodeType(
  id: string,
  overrides: Partial<NodeTypeRecord> = {},
): NodeTypeRecord {
  return {
    id,
    template_id: "template-1",
    walkthrough_id: null,
    name: "Door",
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: "D",
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
    iconSignedUrl: null,
    ...overrides,
  };
}

function template(
  id: string,
  nodeTypes: NodeTypeRecord[] = [nodeType("type-1")],
): TemplateRecord {
  return {
    id,
    name: "Punch",
    description: null,
    nodeTypes,
  };
}

function patches() {
  return JSON.parse(screen.getByTestId("patches").textContent || "{}") as Record<
    string,
    Partial<NodeTypeRecord>
  >;
}

function Harness({
  templates = [template("template-1")],
}: {
  templates?: TemplateRecord[];
}) {
  const actions = useTemplateEditorActions({ templates });
  const [renameResult, setRenameResult] = useState("");

  return (
    <div>
      <div data-testid="selected-template">{actions.selectedTemplate?.id ?? ""}</div>
      <div data-testid="template-names">{actions.templates.map((item) => item.name).join("|")}</div>
      <div data-testid="template-counts">
        {actions.templates.map((item) => `${item.id}:${item.nodeTypes.length}`).join("|")}
      </div>
      <div data-testid="selected-type">{actions.selectedType?.id ?? ""}</div>
      <div data-testid="type-list">
        {actions.selectedTemplate?.nodeTypes
          .map((type) => `${type.id}:${type.name}`)
          .join("|") ?? ""}
      </div>
      <div data-testid="patches">{JSON.stringify(actions.appearancePatches)}</div>
      <div data-testid="error">{actions.error ?? ""}</div>
      <div data-testid="rename-result">{renameResult}</div>
      <input
        aria-label="New template name"
        value={actions.newName}
        onChange={(event) => actions.setNewName(event.target.value)}
      />
      <button type="button" onClick={() => actions.createTemplate()}>
        Create template
      </button>
      <input
        aria-label="Category name"
        value={actions.typeName}
        onChange={(event) => actions.setTypeName(event.target.value)}
      />
      <button
        type="button"
        onClick={() => actions.commitTypeRename("type-1", " Renamed ")}
      >
        Queue rename
      </button>
      <button type="button" onClick={() => actions.commitTemplateRename("Lobby")}>
        Rename template
      </button>
      <button
        type="button"
        onClick={() =>
          setRenameResult(
            `${actions.commitTemplateRename("T".repeat(200))}:${actions.templateNameProblem("T".repeat(200)) ?? ""}`,
          )
        }
      >
        Rename template too long
      </button>
      <button
        type="button"
        onClick={() =>
          setRenameResult(
            `${actions.commitTypeRename("type-2", "door")}:${actions.categoryNameProblem("type-2", "door") ?? ""}`,
          )
        }
      >
        Rename category duplicate
      </button>
      <button type="button" onClick={() => setRenameResult(JSON.stringify(actions.takeLookDraft("type-1")))}>
        Take look draft
      </button>
      <button type="button" onClick={actions.createCategory}>
        Create category
      </button>
      <button
        type="button"
        onClick={() =>
          actions.saveAppearance({
            state: {
              ringColor: "#222222",
              fillColor: "#eeeeee",
              textColor: "#333333",
              glyph: "R",
              iconMode: "inset",
              iconOffsetX: 0.1,
              iconOffsetY: -0.2,
              iconScale: 1.2,
            },
            iconOnlyMode: false,
          })
        }
      >
        Save appearance
      </button>
      <button
        type="button"
        onClick={() => actions.reorderCategoryIds(["type-2", "type-1"])}
      >
        Reorder categories
      </button>
    </div>
  );
}

describe("useTemplateEditorActions", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.refresh.mockClear();
    mocks.acceptTemplateLibraryShareAction.mockReset();
    mocks.copyTemplateNodeTypesAction.mockReset();
    mocks.createTemplateAction.mockReset();
    mocks.createTemplateNodeTypeAction.mockReset();
    mocks.deleteTemplateNodeTypesAction.mockReset();
    mocks.deleteTemplatesAction.mockReset();
    mocks.duplicateTemplateNodeTypesAction.mockReset();
    mocks.duplicateTemplatesAction.mockReset();
    mocks.listTemplateLibrarySharesAction.mockReset();
    mocks.moveTemplateNodeTypesAction.mockReset();
    mocks.reorderTemplateNodeTypesAction.mockReset();
    mocks.shareTemplateLibraryItemAction.mockReset();
    mocks.updateTemplateAction.mockReset();
    mocks.updateTemplateNodeTypeAction.mockReset();
    mocks.acceptTemplateLibraryShareAction.mockResolvedValue({
      ok: true,
      templateId: "template-new",
      nodeTypeId: null,
    });
    mocks.copyTemplateNodeTypesAction.mockResolvedValue({ ok: true, copied: 1 });
    mocks.createTemplateAction.mockResolvedValue({ ok: true, templateId: "template-new" });
    mocks.createTemplateNodeTypeAction.mockResolvedValue({
      ok: true,
      nodeTypeId: "type-new",
    });
    mocks.deleteTemplateNodeTypesAction.mockResolvedValue({ ok: true, deleted: 1 });
    mocks.deleteTemplatesAction.mockResolvedValue({ ok: true, deleted: 1 });
    mocks.duplicateTemplateNodeTypesAction.mockResolvedValue({
      ok: true,
      duplicated: 1,
    });
    mocks.duplicateTemplatesAction.mockResolvedValue({ ok: true, duplicated: 1 });
    mocks.listTemplateLibrarySharesAction.mockResolvedValue({ ok: true, shares: [] });
    mocks.moveTemplateNodeTypesAction.mockResolvedValue({ ok: true, moved: 1 });
    mocks.reorderTemplateNodeTypesAction.mockResolvedValue({ ok: true });
    mocks.shareTemplateLibraryItemAction.mockResolvedValue({
      ok: true,
      shareId: "share-1",
    });
    mocks.updateTemplateAction.mockResolvedValue({ ok: true });
    mocks.updateTemplateNodeTypeAction.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a category rename at once and saves it by itself (KAL-933)", async () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Queue rename" }));

    expect(patches()).toEqual({
      "type-1": { name: "Renamed" },
    });
    // It used to wait for the Node look's Save, which never lit for a name alone.
    await waitFor(() => {
      expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith({
        nodeTypeId: "type-1",
        name: "Renamed",
      });
    });
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
  });

  it("takes a category rename back off the screen when the server refuses it", async () => {
    mocks.updateTemplateNodeTypeAction.mockResolvedValueOnce({
      ok: false,
      reason: "Only the template owner can edit this template.",
    });
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Queue rename" }));

    await waitFor(() => {
      expect(screen.getByTestId("error").textContent).toBe(
        "Only the template owner can edit this template.",
      );
    });
    expect(patches()).toEqual({});
  });

  it("adds categories optimistically and swaps the temp id after create succeeds", async () => {
    const createResult = deferred<{ ok: true; nodeTypeId: string }>();
    mocks.createTemplateNodeTypeAction.mockReturnValueOnce(createResult.promise);
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Window" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(screen.getByTestId("type-list").textContent).toContain("temp-");
    expect(screen.getByTestId("type-list").textContent).toContain(":Window");
    expect(screen.getByTestId("template-counts").textContent).toBe("template-1:2");
    expect(screen.getByTestId("selected-type").textContent).toMatch(/^temp-/);
    expect(mocks.createTemplateNodeTypeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        templateId: "template-1",
        name: "Window",
        fillColor: "#ffffff",
      }),
    );

    await act(async () => {
      createResult.resolve({ ok: true, nodeTypeId: "type-new" });
      await createResult.promise;
    });

    await waitFor(() => {
      expect(screen.getByTestId("selected-type").textContent).toBe("type-new");
    });
    expect(screen.getByTestId("type-list").textContent).toContain("type-new:Window");
    expect(screen.getByTestId("template-counts").textContent).toBe("template-1:2");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("shows and selects a newly created template before server props refresh (#382)", async () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("New template name"), {
      target: { value: "Security" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));

    await waitFor(() => {
      expect(screen.getByTestId("selected-template").textContent).toBe("template-new");
    });
    expect(screen.getByTestId("template-names").textContent).toBe("Punch|Security");
    expect(screen.getByTestId("template-counts").textContent).toBe(
      "template-1:1|template-new:0",
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("rolls back appearance fields after failed save but keeps the saved rename", async () => {
    const saveResult = deferred<{ ok: false; reason: string }>();
    const updates: unknown[] = [];
    const removeNodeTypeUpdated = addWalkthroughEventListener(
      "walkthrough.nodeType.updated",
      (event) => updates.push(event.detail),
    );
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Queue rename" }));
    await waitFor(() => {
      expect(patches()["type-1"]?.name).toBe("Renamed");
    });
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    mocks.updateTemplateNodeTypeAction.mockReturnValueOnce(saveResult.promise);
    updates.length = 0;

    fireEvent.click(screen.getByRole("button", { name: "Save appearance" }));

    await waitFor(() => {
      expect(patches()["type-1"]?.color).toBe("#222222");
    });
    expect(updates).toEqual([
      expect.objectContaining({
        id: "type-1",
        color: "#222222",
        fill_color: "#eeeeee",
      }),
    ]);
    expect(mocks.updateTemplateNodeTypeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeTypeId: "type-1",
        name: "Renamed",
        color: "#222222",
      }),
    );

    await act(async () => {
      saveResult.resolve({ ok: false, reason: "Save failed." });
      await saveResult.promise;
    });

    // The look goes back to what the server has, but the edits are kept for
    // the next time this Category opens, and the line says so (KAL-933).
    await waitFor(() => {
      expect(screen.getByTestId("error").textContent).toBe(
        "Couldn\u2019t save how Renamed Nodes look: Save failed. Your changes are kept; open Renamed to try again.",
      );
    });
    expect(patches()).toEqual({
      "type-1": { name: "Renamed" },
    });
    // Only the rename's save refreshed; the refused look did not.
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    // Opening the Category again gets the kept edits, once.
    fireEvent.click(screen.getByRole("button", { name: "Take look draft" }));
    expect(JSON.parse(screen.getByTestId("rename-result").textContent || "null")).toMatchObject({
      ringColor: "#222222",
      fillColor: "#eeeeee",
    });
    fireEvent.click(screen.getByRole("button", { name: "Take look draft" }));
    expect(screen.getByTestId("rename-result").textContent).toBe("null");
    removeNodeTypeUpdated();
  });

  it("reorders categories optimistically and persists the ordered ids", async () => {
    render(
      <Harness
        templates={[
          template("template-1", [
            nodeType("type-1", { name: "Door" }),
            nodeType("type-2", { name: "Window" }),
          ]),
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reorder categories" }));

    await waitFor(() => {
      expect(screen.getByTestId("type-list").textContent).toBe(
        "type-2:Window|type-1:Door",
      );
    });
    expect(mocks.reorderTemplateNodeTypesAction).toHaveBeenCalledWith({
      templateId: "template-1",
      nodeTypeIds: ["type-2", "type-1"],
    });
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("rejects template names over 80 chars on create and rename without truncating (#523)", () => {
    render(<Harness />);
    const longName = "X".repeat(200);

    fireEvent.change(screen.getByLabelText("New template name"), {
      target: { value: longName },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create template" }));

    expect(screen.getByTestId("error").textContent).toBe(
      "Template name is too long (max 80 chars).",
    );
    expect(mocks.createTemplateAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Rename template too long" }));
    // Refused: the field stays open with the reason under it (KAL-933).
    expect(screen.getByTestId("rename-result").textContent).toBe(
      "false:Template name is too long (max 80 chars).",
    );
    expect(screen.getByTestId("template-names").textContent).toBe("Punch");
    expect(mocks.updateTemplateAction).not.toHaveBeenCalled();
  });

  it("rejects duplicate category names in the same template on create and rename (#524)", () => {
    render(
      <Harness
        templates={[
          template("template-1", [
            nodeType("type-1", { name: "Door" }),
            nodeType("type-2", { name: "Window" }),
          ]),
        ]}
      />,
    );

    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "  DOOR  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(screen.getByTestId("error").textContent).toBe(
      'A category named "DOOR" already exists in this template.',
    );
    expect(mocks.createTemplateNodeTypeAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("type-list").textContent).toBe("type-1:Door|type-2:Window");

    fireEvent.click(screen.getByRole("button", { name: "Rename category duplicate" }));
    expect(screen.getByTestId("rename-result").textContent).toBe(
      'false:A category named "door" already exists in this template.',
    );
    expect(patches()).toEqual({});
  });

  describe("with no connection", () => {
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));

    it("keeps a Category's new look on screen and sends it after a reload", async () => {
      mocks.updateTemplateNodeTypeAction.mockImplementationOnce(offline);
      const first = render(<Harness />);
      await act(async () => {});

      fireEvent.click(screen.getByRole("button", { name: "Save appearance" }));
      await waitFor(() => {
        expect(window.localStorage.getItem("walkthru:pending-template-edits")).toContain("#222222");
      });
      expect(patches()["type-1"]?.color).toBe("#222222");
      expect(screen.getByTestId("error").textContent).toBe("");
      expect(mocks.refresh).not.toHaveBeenCalled();
      first.unmount();

      render(<Harness />);
      await waitFor(() => {
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
      });
      expect(patches()["type-1"]?.fill_color).toBe("#eeeeee");
      expect(mocks.updateTemplateNodeTypeAction).toHaveBeenLastCalledWith(
        expect.objectContaining({ nodeTypeId: "type-1", color: "#222222", glyph: "R" }),
      );
      expect(window.localStorage.getItem("walkthru:pending-template-edits")).toBeNull();
    });

    it("shows a template's new name until the connection is back", async () => {
      mocks.updateTemplateAction.mockImplementationOnce(offline);
      render(<Harness />);
      await act(async () => {});

      fireEvent.click(screen.getByRole("button", { name: "Rename template" }));
      await waitFor(() => {
        expect(window.localStorage.getItem("walkthru:pending-template-edits")).toContain("Lobby");
      });
      expect(screen.getByTestId("template-names").textContent).toBe("Lobby");
      expect(screen.getByTestId("error").textContent).toBe("");

      await act(async () => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => {
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
      });
      expect(mocks.updateTemplateAction).toHaveBeenLastCalledWith({ templateId: "template-1", name: "Lobby" });
      expect(window.localStorage.getItem("walkthru:pending-template-edits")).toBeNull();
    });
  });
});
