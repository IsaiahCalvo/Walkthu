// @vitest-environment jsdom
// KAL-932: Documents picks, moves, copies and deletes the way Survey's does.
import { useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

const mocks = vi.hoisted(() => ({
  setArchived: vi.fn(),
  duplicate: vi.fn(),
  move: vi.fn(),
  link: vi.fn(),
}));
vi.mock("@/app/actions/document-archive-actions", () => ({
  setDocumentArchived: (id: string, archived: boolean) => mocks.setArchived(id, archived),
}));
vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({
  duplicateWalkthroughAction: (input: unknown) => mocks.duplicate(input),
}));
vi.mock("@/lib/device-cache/live-thumbnail-cache", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  copyLiveThumbnail: async () => undefined,
}));
vi.mock("@/lib/suite/project-client", () => ({
  readProjectRoles: async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, id === "p-viewer" ? "viewer" : "editor"])),
  moveProjectWalk: (...args: unknown[]) => mocks.move(...args),
  linkProjectWalk: (...args: unknown[]) => mocks.link(...args),
  unlinkProjectWalk: vi.fn(),
}));

const USER = "user-1";

function walkthrough(id: string, name: string, extra: Partial<Walkthrough> = {}): Walkthrough {
  return { id, name, address: null, status: "field-ready", updated_at: "2026-05-29T12:00:00Z", owner_id: USER, ...extra };
}

const docs = [
  walkthrough("a", "Alpha", { project: { id: "p-old", name: "Old project" } }),
  walkthrough("b", "Bravo", { project: { id: "p-old", name: "Old project" } }),
  walkthrough("c", "Charlie"),
  walkthrough("d", "Delta"),
];

type Props = ComponentProps<typeof HomeIndex>;

/** HomeIndex with the picks kept as HomeTabContent keeps them. */
function Home(overrides: Partial<Props> & { startSelectMode?: boolean }) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(overrides.startSelectMode ?? false);
  return (
    <HomeIndex
      initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
      userId={USER}
      walkthroughs={docs}
      templates={[]}
      selectMode={selectMode}
      selectedIds={selectedIds}
      deleteError={null}
      onToggleSelect={(id) => setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      })}
      onOpenWalkthrough={vi.fn()}
      onEnterSelectMode={() => setSelectMode(true)}
      onExitSelectMode={() => { setSelectMode(false); setSelectedIds(new Set()); }}
      onWalkthroughAction={vi.fn()}
      hasMoreWalkthroughs={false}
      isLoadingMoreWalkthroughs={false}
      loadMoreWalkthroughsError={null}
      onLoadMoreWalkthroughs={vi.fn()}
      onJumpToTemplates={vi.fn()}
      onUpload={vi.fn()}
      uploadDisabled={false}
      uploadError={null}
      onRetryUpload={vi.fn()}
      {...overrides}
    />
  );
}

const card = (id: string) => document.querySelector(`[data-walkthrough-card='${id}']`) as HTMLElement;
const picked = () => [...document.querySelectorAll("[data-walkthrough-card][data-selected='true']")]
  .map((el) => el.getAttribute("data-walkthrough-card"));

beforeEach(() => {
  mocks.setArchived.mockResolvedValue({ ok: true });
  mocks.duplicate.mockImplementation(async ({ walkthroughId }: { walkthroughId: string }) => ({ ok: true, walkthroughId: `${walkthroughId}-copy`, name: "copy" }));
  mocks.move.mockResolvedValue({ left: [], error: null });
  mocks.link.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    projects: [{ id: "p-old", name: "Old project", role: "owner" }, { id: "p-new", name: "Roof survey", role: "editor" }, { id: "p-ro", name: "Read only", role: "viewer" }],
    previousOffset: null,
    nextOffset: null,
  }), { status: 200 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("picking documents on a desktop", () => {
  it("picks one on a click, a range on Shift-click and one more on Cmd-click", () => {
    render(<Home />);
    fireEvent.click(card("b"));
    expect(picked()).toEqual(["b"]);
    fireEvent.click(card("d"), { shiftKey: true });
    expect(picked()).toEqual(["b", "c", "d"]);
    fireEvent.click(card("a"), { metaKey: true });
    expect(picked()).toEqual(["a", "b", "c", "d"]);
    fireEvent.click(card("c"), { ctrlKey: true });
    expect(picked()).toEqual(["a", "b", "d"]);
    fireEvent.click(card("c"));
    expect(picked()).toEqual(["c"]);
  });

  it("picks everything on Cmd+A and lets go on Escape, but not from the search field", () => {
    render(<Home />);
    fireEvent.keyDown(window, { key: "a", metaKey: true });
    expect(picked()).toEqual(["a", "b", "c", "d"]);
    fireEvent.keyDown(screen.getByPlaceholderText("Search documents"), { key: "Escape" });
    expect(picked()).toHaveLength(4);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(picked()).toEqual([]);
  });

  it("turns the Preview into an N selected pane with names and actions", () => {
    render(<Home />);
    fireEvent.click(card("a"));
    expect(screen.getByTestId("walkthrough-preview")).toBeTruthy();
    fireEvent.click(card("b"), { metaKey: true });
    const pane = screen.getByTestId("selection-pane");
    expect(within(pane).getByRole("heading", { name: "2 documents selected" })).toBeTruthy();
    expect(within(pane).getByText("Alpha")).toBeTruthy();
    const actions = [...pane.querySelectorAll("[data-pane-action]")].map((el) => el.getAttribute("data-pane-action"));
    expect(actions).toEqual(["duplicate", "move", "copy", "share", "delete", "download", "labels"]);
    // Share works on one document; with two it says so instead.
    expect(pane.querySelector("[data-pane-action='share']")!.getAttribute("data-tip")).toBe("Share one document at a time");
    fireEvent.click(within(pane).getByRole("button", { name: "Clear selection" }));
    expect(picked()).toEqual([]);
    expect(screen.queryByTestId("selection-pane")).toBeNull();
  });
});

describe("Select mode", () => {
  it("shows All, the actions and Done, and the header box picks every row", () => {
    render(<Home startSelectMode />);
    expect(screen.getByTestId("select-mode-toggle").textContent).toBe("Done");
    const bar = screen.getByRole("toolbar", { name: "Selection actions" });
    // Nothing picked: every action is off and says what is missing.
    expect(within(bar).getByRole("button", { name: "Move to project…" }).getAttribute("data-tip")).toBe("Select something to move");
    fireEvent.click(within(bar).getByRole("button", { name: "Select all" }));
    expect(picked()).toEqual(["a", "b", "c", "d"]);
    expect(within(bar).getByRole("button", { name: "Select none" }).textContent).toBe("None");
    const box = screen.getByTestId("select-all-box");
    expect(box.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(box);
    expect(picked()).toEqual([]);
    fireEvent.click(card("c"));
    expect(box.getAttribute("aria-checked")).toBe("mixed");
  });
});

describe("bulk actions", () => {
  it("moves picked documents to Archive with Undo", async () => {
    const onChanged = vi.fn();
    render(<Home startSelectMode onChanged={onChanged} />);
    fireEvent.click(card("a"));
    fireEvent.click(card("c"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("delete-selected-button"));
    });
    expect(mocks.setArchived.mock.calls).toEqual([["a", true], ["c", true]]);
    expect(card("a")).toBeNull();
    expect(card("c")).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("0 selected");
    expect(onChanged).toHaveBeenCalled();
    const toast = await screen.findByTestId("home-toast");
    expect(toast.textContent).toContain("Moved 2 documents to Archive");
    await act(async () => {
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
    });
    expect(mocks.setArchived).toHaveBeenCalledWith("a", false);
    expect(mocks.setArchived).toHaveBeenCalledWith("c", false);
    expect(card("a")).toBeTruthy();
  });

  it("brings a row back and says so when Archive refuses it", async () => {
    mocks.setArchived.mockResolvedValueOnce({ ok: false });
    render(<Home startSelectMode />);
    fireEvent.click(card("b"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("delete-selected-button"));
    });
    expect(card("b")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t move it to Archive");
  });

  it("moves picked documents into another project, out of the one they were in", async () => {
    render(<Home />);
    fireEvent.click(card("a"));
    fireEvent.click(card("b"), { metaKey: true });
    fireEvent.click(screen.getByTestId("selection-pane").querySelector("[data-pane-action='move']")!);
    const dialog = await screen.findByTestId("move-to-project-dialog");
    // A viewer's project can't take documents; the one they are in is greyed out.
    await within(dialog).findByRole("option", { name: "Roof survey" });
    expect(within(dialog).queryByRole("option", { name: /Read only/ })).toBeNull();
    expect(within(dialog).getByRole("option", { name: "Old project (in it now)" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(within(dialog).getByRole("option", { name: "Roof survey" }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Move here" }));
    });
    expect(mocks.move.mock.calls).toEqual([["p-new", "a", ["p-old"]], ["p-new", "b", ["p-old"]]]);
    expect((await screen.findByTestId("home-toast")).textContent).toBe("Moved 2 documents to Roof surveyUndo");
    await waitFor(() => expect(screen.queryByTestId("move-to-project-dialog")).toBeNull());
  });

  it("copies by duplicating, then putting the copy in the project", async () => {
    render(<Home />);
    fireEvent.click(card("c"));
    fireEvent.contextMenu(card("c"), { clientX: 10, clientY: 10 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy to project…" }));
    const dialog = await screen.findByTestId("move-to-project-dialog");
    fireEvent.click(await within(dialog).findByRole("option", { name: "Roof survey" }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Copy here" }));
    });
    expect(mocks.duplicate).toHaveBeenCalledWith({ walkthroughId: "c" });
    expect(mocks.link).toHaveBeenCalledWith("p-new", "c-copy");
  });

  it("acts on every pick when the right-click lands inside a multi-selection", () => {
    render(<Home />);
    fireEvent.click(card("a"));
    fireEvent.click(card("b"), { metaKey: true });
    fireEvent.contextMenu(card("b"), { clientX: 10, clientY: 10 });
    const menu = screen.getByRole("menu", { name: "Actions for 2 documents" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent))
      .toEqual(["Download", "Move to project…", "Copy to project…", "Duplicate", "Add labels…", "Share", "Delete 2 documents"]);
    expect(within(menu).getByRole("menuitem", { name: "Share" }).getAttribute("aria-disabled")).toBe("true");
    cleanup();
    render(<Home />);
    fireEvent.contextMenu(card("d"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menu", { name: "Walkthrough actions" })).toBeTruthy();
  });
});
