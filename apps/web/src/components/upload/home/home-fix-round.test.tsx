// @vitest-environment jsdom
// KAL-932 fix round: Home's one row menu, its toasts, the Select bar on a
// phone, Archive's projects, and the rules behind Move, Copy and Undo.
import { useState } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeRowMenu, type RowMenuAt } from "./home-row-menu";
import { HOME_UNDO_TOAST_MS, toastsToClose, useHomeToast } from "./home-toast";
import { selectedCountLabel, SelectModeBar, splitBarActions, type SelectAction } from "./select-mode-bar";
import { archiveRowMeta, deletesInLabel, ArchivePanel } from "./archive-panel";
import { PROJECT_OWNER_ONLY, deleteProjectMessage, projectActionReason, readCounts } from "./use-project-list-actions";
import { keepHidden, STILL_WORKING, useDocumentActions } from "./use-document-actions";
import { onlyProjectOf, projectIdsOf } from "./documents-bulk";
import { documentDrag } from "./document-drag";
import { EditorialSidebar } from "./home-sidebar";
import type { Walkthrough } from "./home-types";

const mocks = vi.hoisted(() => ({
  setArchived: vi.fn(),
  listArchived: vi.fn(),
  duplicate: vi.fn(),
  deleteWalks: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  move: vi.fn(),
  roles: vi.fn(),
  archivedProjects: vi.fn(),
  restoreProject: vi.fn(),
}));
vi.mock("@/app/actions/document-archive-actions", () => ({
  setDocumentArchived: (id: string, archived: boolean) => mocks.setArchived(id, archived),
  listArchivedDocuments: () => mocks.listArchived(),
}));
vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({
  duplicateWalkthroughAction: (input: unknown) => mocks.duplicate(input),
}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: (ids: string[]) => mocks.deleteWalks(ids),
}));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/lib/device-cache/live-thumbnail-cache", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  copyLiveThumbnail: async () => undefined,
}));
vi.mock("@/lib/suite/project-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  linkProjectWalk: (...args: unknown[]) => mocks.link(...args),
  unlinkProjectWalk: (...args: unknown[]) => mocks.unlink(...args),
  moveProjectWalk: (...args: unknown[]) => mocks.move(...args),
  readProjectRoles: (ids: string[]) => mocks.roles(ids),
  listArchivedSuiteProjects: () => mocks.archivedProjects(),
  restoreSuiteProject: (id: string) => mocks.restoreProject(id),
}));

beforeEach(() => {
  mocks.setArchived.mockResolvedValue({ ok: true });
  mocks.listArchived.mockResolvedValue([]);
  mocks.duplicate.mockImplementation(async ({ walkthroughId }: { walkthroughId: string }) => ({ ok: true, walkthroughId: `${walkthroughId}-copy` }));
  mocks.deleteWalks.mockResolvedValue({ ok: true, deleted: 1 });
  mocks.link.mockResolvedValue(undefined);
  mocks.unlink.mockResolvedValue(undefined);
  mocks.move.mockImplementation(async (_to: string, _id: string, from: string[]) => ({ left: from, error: null }));
  mocks.roles.mockImplementation(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, "editor"])));
  mocks.archivedProjects.mockResolvedValue([]);
  mocks.restoreProject.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  documentDrag.end();
});

describe("the row menu", () => {
  function Menu({ onPick = vi.fn(), onExplain = vi.fn() }: { onPick?: (key: string) => void; onExplain?: (reason: string) => void }) {
    const [at, setAt] = useState<RowMenuAt | null>(null);
    return (
      <>
        <button type="button" onClick={(event) => setAt({ x: 10, y: 10, touch: false, trigger: event.currentTarget })}>More</button>
        <HomeRowMenu
          at={at}
          label="Row actions"
          items={[
            { key: "rename", label: "Rename…", reason: "You need edit access to rename this project." },
            { key: "share", label: "Share…" },
            { key: "move", label: "Move to project…" },
            { key: "delete", label: "Delete", danger: true },
          ]}
          onClose={() => setAt(null)}
          onPick={onPick}
          onExplain={onExplain}
        />
      </>
    );
  }

  it("opened with the mouse rests on the menu, and the arrows, Home and End move", () => {
    render(<Menu />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const menu = screen.getByRole("menu", { name: "Row actions" });
    expect(document.activeElement).toBe(menu);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Share…");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Move to project…");
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement?.textContent).toBe("Delete");
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement?.textContent).toBe("Share…");
  });

  it("closes on Escape or Tab with focus back on its button", () => {
    render(<Menu />);
    const more = screen.getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(more);
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("says why an off row can't run on a tap, and names the reason as its description", () => {
    const onExplain = vi.fn();
    const onPick = vi.fn();
    render(<Menu onExplain={onExplain} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const rename = screen.getByRole("menuitem", { name: "Rename…" });
    expect(document.getElementById(rename.getAttribute("aria-describedby")!)?.textContent)
      .toBe("You need edit access to rename this project.");
    fireEvent.click(rename);
    expect(onExplain).toHaveBeenCalledWith("You need edit access to rename this project.");
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("slides out instead of vanishing, and is closed to everything while it does", () => {
    vi.useFakeTimers();
    render(<Menu />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Share…" }));
    const leaving = document.querySelector("[data-menu-motion][data-leaving]");
    expect(leaving).toBeTruthy();
    expect(leaving?.getAttribute("aria-hidden")).toBe("true");
    act(() => { vi.advanceTimersByTime(200); });
    expect(document.querySelector("[data-menu-motion]")).toBeNull();
  });
});

describe("Home's toasts", () => {
  it("closes the oldest toast without an Undo first", () => {
    expect(toastsToClose([{ id: 1, undo: true }, { id: 2 }, { id: 3, undo: true }, { id: 4 }], 3)).toEqual([2]);
    expect(toastsToClose([{ id: 1, undo: true }, { id: 2, undo: true }, { id: 3, undo: true }, { id: 4, undo: true }], 3)).toEqual([1]);
    expect(toastsToClose([{ id: 1 }, { id: 2, closing: true }], 3)).toEqual([]);
  });

  it("keeps an earlier Undo when a newer note comes, and waits while the pointer rests on it", () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    let toast: ReturnType<typeof useHomeToast> | null = null;
    function Harness() {
      toast = useHomeToast();
      return <>{toast.node}</>;
    }
    render(<Harness />);
    act(() => toast!.show({ text: "Moved to Archive", undo }));
    act(() => toast!.show({ text: "Still working on the last change…" }));
    const shown = () => screen.queryAllByRole("status").map((card) => card.textContent);
    expect(shown()).toEqual(["Moved to ArchiveUndo", "Still working on the last change…"]);
    fireEvent.pointerEnter(screen.getAllByRole("status")[0]);
    act(() => { vi.advanceTimersByTime(HOME_UNDO_TOAST_MS + 9000); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(shown()).toEqual(["Moved to ArchiveUndo"]);
    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
  });
});

describe("the Select bar on a phone", () => {
  const action = (key: string): SelectAction => ({ key, label: key, verb: key, icon: <svg />, run: vi.fn() });

  it("folds actions past two into More so it never scrolls sideways", () => {
    expect(splitBarActions([1, 2, 3], true)).toEqual({ inline: [1, 2, 3], more: [] });
    expect(splitBarActions([1, 2, 3, 4, 5], true)).toEqual({ inline: [1, 2], more: [3, 4, 5] });
    expect(splitBarActions([1, 2, 3, 4, 5], false).more).toEqual([]);
    const actions = ["Duplicate", "Move", "Copy", "Share", "Delete"].map(action);
    render(<SelectModeBar phone count={2} total={4} allSelected={false} onToggleAll={vi.fn()} actions={actions} />);
    const bar = screen.getByRole("toolbar");
    expect(bar.className).not.toContain("overflow-x-auto");
    expect(within(bar).queryByRole("button", { name: "Copy" })).toBeNull();
    fireEvent.click(within(bar).getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy" }));
    expect(actions[2].run).toHaveBeenCalled();
  });

  it("shows and reads out how many are picked", () => {
    expect(selectedCountLabel(0)).toBe("None selected");
    render(<SelectModeBar phone count={3} total={4} allSelected={false} actions={[]} />);
    const count = screen.getByTestId("select-count");
    expect(count.textContent).toBe("3 selected");
    expect(count.getAttribute("aria-live")).toBe("polite");
  });
});

describe("Archive's dates and projects", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");

  it("says when a row was archived and when a project goes for good", () => {
    expect(deletesInLabel("2026-12-24T12:00:00Z", now)).toBe("Deletes in 12 days");
    expect(deletesInLabel("2026-12-13T11:00:00Z", now)).toBe("Deletes in 1 day");
    expect(deletesInLabel("2026-12-12T00:00:00Z", now)).toBe("Deletes today");
    expect(deletesInLabel(null, now)).toBe("");
    expect(archiveRowMeta({ key: "p", id: "p", kind: "project", name: "Old school", archivedAt: "2026-12-01T12:00:00Z", expiresAt: "2026-12-31T12:00:00Z", documentCount: 3 }, now))
      .toBe("Project · 3 Survey documents · Archived Dec 1, 2026 · Deletes in 19 days");
    expect(archiveRowMeta({ key: "d", id: "d", kind: "document", name: "Walk", archivedAt: "2026-12-10T12:00:00Z" }, now))
      .toBe("Document · Archived Dec 10, 2026");
  });

  it("lists deleted projects beside documents and restores one with its Survey documents", async () => {
    mocks.listArchived.mockResolvedValue([{ id: "doc-1", name: "Lobby walk", archived_at: "2026-12-10T12:00:00Z" }]);
    mocks.archivedProjects.mockResolvedValue([{
      id: "proj-1", name: "Old school", archivedAt: "2026-12-11T12:00:00Z", expiresAt: "2027-01-10T12:00:00Z", documentCount: 2,
    }]);
    const onRestore = vi.fn();
    render(<ArchivePanel onRestore={onRestore} />);
    expect(await screen.findByRole("button", { name: "Old school" })).toBeTruthy();
    expect(screen.getByTestId("archive-count").textContent).toBe("2 items");
    // Newest archived first, across both kinds.
    expect([...document.querySelectorAll("[data-archive-name]")].map((el) => el.textContent)).toEqual(["Old school", "Lobby walk"]);
    const row = document.querySelector("[data-archive-row='proj-1']")!.closest("li")!;
    expect(row.textContent).toContain("Old school2 Survey documentsProjectDec 11, 2026");
    // The first row shows in the pane; a project is deleted forever in Survey.
    const pane = screen.getByTestId("archive-preview");
    const forever = within(pane).getByRole("button", { name: "Delete forever" });
    expect(forever.getAttribute("data-tip")).toBe("Delete a project forever in Survey");
    expect(forever.getAttribute("aria-disabled")).toBe("true");
    // A desktop click picks the row, as Documents' does.
    fireEvent.click(document.querySelector("[data-archive-row='proj-1']")!);
    expect(document.querySelector("[data-archive-row='proj-1']")!.getAttribute("aria-pressed")).toBe("true");
    await act(async () => {
      fireEvent.click(within(pane).getByRole("button", { name: "Restore" }));
    });
    expect(mocks.restoreProject).toHaveBeenCalledWith("proj-1");
    expect(onRestore).toHaveBeenCalled();
    expect(document.querySelector("[data-archive-row='proj-1']")).toBeNull();
  });
});

describe("Delete for a project", () => {
  it("counts only your own documents, says members lose it, and that drawings and Walkthru documents stay (D4)", () => {
    const project = { id: "p", name: "School" };
    expect(deleteProjectMessage([project], [{ survey: 3, walkthru: 1, drawings: 2 }]))
      .toBe("It goes to Archive with your 3 Survey documents in it. Anyone it is shared with loses access, and their own documents in it stay theirs. You can restore it from Archive for 30 days; after that Survey deletes it for good. Its 2 Plot drawings stay with it. Your 1 Walkthru document in it stays in Documents.");
    expect(deleteProjectMessage([project], [null])).toContain("with your Survey documents in it");
  });

  it("reads only the signed-in person's Survey and Walkthru documents (D4)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      walks: [{ id: "w1", name: "A", ownerId: "me" }, { id: "w2", name: "B", ownerId: "them" }],
      documents: [{ id: "d1", name: "C", ownerId: "me" }, { id: "d2", name: "D", ownerId: "them" }, { id: "d3", name: "E", ownerId: "them" }],
      drawings: [{ id: "j1", name: "Plan" }],
    }), { status: 200 })));
    await expect(readCounts("p", "me")).resolves.toEqual({ survey: 1, walkthru: 1, drawings: 1 });
    vi.unstubAllGlobals();
  });

  it("offers Delete only to the person who made the project (D9)", () => {
    expect(projectActionReason({ id: "p", name: "Mine", role: "owner", creator: true }, "delete")).toBeNull();
    expect(projectActionReason({ id: "p", name: "Promoted", role: "owner", creator: false }, "delete")).toBe(PROJECT_OWNER_ONLY);
  });
});

describe("Move, Copy and Undo", () => {
  const ref = (id: string, projectIds: string[] = []) => ({ id, name: id.toUpperCase(), projectIds });
  const destination = { id: "p-new", name: "Roof survey", role: "editor" };

  it("clears a hidden row once the server's list no longer names it", () => {
    const hidden = new Set(["a", "b"]);
    expect([...keepHidden(hidden, ["b", "c"])]).toEqual(["b"]);
    expect(keepHidden(hidden, ["a", "b"])).toBe(hidden);
  });

  it("knows every project a document is in", () => {
    const doc = { id: "a", name: "A", address: null, status: "", updated_at: "", project: { id: "p1", name: "One" }, project_ids: ["p1", "p2"] } as Walkthrough;
    expect(projectIdsOf(doc)).toEqual(["p1", "p2"]);
    expect(onlyProjectOf([doc])).toBeNull();
    expect(onlyProjectOf([{ ...doc, project_ids: undefined }])).toBe("p1");
  });

  it("leaves a document where it is when its project is view-only, before changing anything", async () => {
    mocks.roles.mockResolvedValue({ "p-view": "viewer" });
    const showToast = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast }));
    await expect(result.current.changeProject([ref("a", ["p-view"])], destination, "move"))
      .rejects.toThrow("You need edit access to the project it is in now to move it out.");
    expect(mocks.move).not.toHaveBeenCalled();
  });

  it("moves out of every project it was in, and Undo puts it back", async () => {
    const showToast = vi.fn();
    const onChanged = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast, onChanged }));
    await act(async () => {
      await result.current.changeProject([ref("a", ["p1", "p2"])], destination, "move");
    });
    expect(mocks.move).toHaveBeenCalledWith("p-new", "a", ["p1", "p2"]);
    const toast = showToast.mock.calls.at(-1)![0];
    expect(toast.text).toBe("Moved 1 document to Roof survey");
    await act(async () => {
      toast.undo();
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(mocks.unlink).toHaveBeenCalledWith("p-new", "a"));
    expect(mocks.link.mock.calls).toEqual([["p1", "a"], ["p2", "a"]]);
  });

  it("takes a copy back out when it can't join the project", async () => {
    mocks.link.mockRejectedValueOnce(new Error("You need edit access to this project."));
    const showToast = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast }));
    await expect(result.current.changeProject([ref("c")], destination, "copy")).rejects.toThrow("You need edit access to this project.");
    expect(mocks.deleteWalks).toHaveBeenCalledWith(["c-copy"]);
  });

  it("says where a copy is when it can be neither added nor taken back", async () => {
    mocks.link.mockRejectedValueOnce(new Error("nope"));
    mocks.deleteWalks.mockResolvedValueOnce({ ok: false });
    const showToast = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast }));
    await act(async () => {
      await result.current.changeProject([ref("c")], destination, "copy");
    });
    expect(showToast).toHaveBeenLastCalledWith({ kind: "error", text: "Copied, but not added to Roof survey. The copy is in Documents." });
  });

  it("runs one change at a time, Move included", async () => {
    let finish: (value: { ok: boolean }) => void = () => {};
    mocks.setArchived.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const showToast = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast }));
    let archiving: Promise<unknown> = Promise.resolve();
    act(() => { archiving = result.current.archive([ref("a")]); });
    await expect(result.current.changeProject([ref("b")], destination, "move")).rejects.toThrow(STILL_WORKING);
    // One message: the picker shows the reason, no toast says it again (D11).
    expect(showToast.mock.calls.filter(([toast]) => toast.text === STILL_WORKING)).toHaveLength(0);
    await act(async () => {
      finish({ ok: true });
      await archiving;
    });
  });

  it("keeps a move that stopped partway, says so truthfully, and Undo still puts it back (D5)", async () => {
    mocks.move.mockResolvedValueOnce({ left: ["p1"], error: new Error("nope") });
    const showToast = vi.fn();
    const { result } = renderHook(() => useDocumentActions({ showToast }));
    await act(async () => {
      await result.current.changeProject([ref("a", ["p1", "p2"])], destination, "move");
    });
    const toast = showToast.mock.calls.at(-1)![0];
    expect(toast.kind).toBe("error");
    expect(toast.text).toBe("Couldn’t finish the move to Roof survey. 1 joined it but couldn’t leave a project it was in.");
    await act(async () => {
      toast.undo();
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(mocks.unlink).toHaveBeenCalledWith("p-new", "a"));
    expect(mocks.link.mock.calls).toEqual([["p1", "a"]]);
  });
});

describe("dragging documents onto a project", () => {
  it("lists the projects you can add to under Projects while a drag is on, and drops there", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      projects: [{ id: "p1", name: "Roof survey", role: "editor" }, { id: "p2", name: "Read only", role: "viewer" }],
      nextOffset: null, previousOffset: null,
    })));
    const drop = vi.fn();
    render(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={0} walkthroughCount={2} />);
    expect(screen.queryByTestId("project-drop-list")).toBeNull();
    act(() => documentDrag.start({ ids: ["a"], drop }));
    const list = await screen.findByTestId("project-drop-list");
    const target = await within(list).findByText("Roof survey");
    expect(within(list).queryByText("Read only")).toBeNull();
    const row = target.closest("li")!;
    const dataTransfer = { types: ["application/x-walkthru-document-ids"], dropEffect: "none", getData: () => "[\"a\"]" };
    fireEvent.dragOver(row, { dataTransfer });
    expect(row.getAttribute("data-over")).toBe("true");
    expect(row.style.outline).toBe("2px solid var(--accent)");
    fireEvent.drop(row, { dataTransfer });
    expect(drop).toHaveBeenCalledWith({ id: "p1", name: "Roof survey", role: "editor" });
    act(() => documentDrag.end());
    expect(screen.queryByTestId("project-drop-list")).toBeNull();
  });
});
