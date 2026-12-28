// @vitest-environment jsdom
// KAL-931 final fix round: Documents' search, dialogs, deletes and focus.
import { useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import { setNewWalks } from "@/lib/desktop/new-walk-list";
import { deleteModeFor } from "./documents-bulk";
import { deleteWalkthroughsInChunks } from "./delete-in-chunks";
import { useHomeToast } from "./home-toast";
import { MoveToProjectDialog, changeProjectLine } from "./move-to-project-dialog";
import { stubPhoneMedia } from "@/test/phone-media";
import { documentDrag, forgetDropProjects } from "./document-drag";
import { EditorialSidebar } from "./home-sidebar";
import type { Walkthrough } from "./home-types";

const mocks = vi.hoisted(() => ({
  setArchived: vi.fn(),
  duplicate: vi.fn(),
  move: vi.fn(),
  link: vi.fn(),
  deleteWalks: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: (ids: string[]) => mocks.deleteWalks(ids),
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
      {...overrides}
    />
  );
}

const card = (id: string) => document.querySelector(`[data-walkthrough-card='${id}']`) as HTMLElement;

beforeEach(() => {
  mocks.setArchived.mockResolvedValue({ ok: true });
  mocks.move.mockResolvedValue({ left: [], error: null });
  mocks.link.mockResolvedValue(undefined);
  mocks.deleteWalks.mockResolvedValue({ ok: true, deleted: 1 });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    projects: [{ id: "p-old", name: "Old project", role: "owner" }, { id: "p-two", name: "Second", role: "editor" }, { id: "p-new", name: "Roof survey", role: "editor" }],
    previousOffset: null,
    nextOffset: null,
  }), { status: 200 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("a row archived during a server search (D1)", () => {
  it("stays hidden when the loaded list comes back without it but the search's answer is still the old one", async () => {
    const searchResults = [docs[0], walkthrough("x", "Xray")];
    const { rerender } = render(<Home walkthroughs={[docs[0]]} searchResults={searchResults} query="ray" startSelectMode />);
    fireEvent.click(card("x"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("delete-selected-button"));
    });
    expect(card("x")).toBeNull();
    // The server's next list (without the row) arrives before the search's.
    rerender(<Home walkthroughs={[docs[0], docs[2]]} searchResults={searchResults} query="ray" startSelectMode />);
    expect(card("x")).toBeNull();
  });
});

describe("a pick of your own and company documents (D12)", () => {
  it("sends your own to Archive with Undo and asks only about the rest", async () => {
    const onDeleteSelected = vi.fn();
    const company = walkthrough("z", "Zulu", { owner_id: "someone-else", can_delete: true });
    render(<Home walkthroughs={[...docs, company]} onDeleteSelected={onDeleteSelected} startSelectMode />);
    fireEvent.click(card("a"));
    fireEvent.click(card("z"));
    const button = screen.getByTestId("delete-selected-button");
    expect(button.getAttribute("aria-label") ?? button.textContent).toBe("Delete…");
    await act(async () => {
      fireEvent.click(button);
    });
    expect(mocks.setArchived.mock.calls).toEqual([["a", true]]);
    expect(onDeleteSelected).toHaveBeenCalledWith({ ids: ["z"], notOwned: true });
    expect((await screen.findByTestId("home-toast")).textContent).toContain("Undo");
  });

  it("knows the modes", () => {
    const own = walkthrough("a", "A");
    const other = walkthrough("b", "B", { owner_id: "x", can_delete: true });
    const locked = walkthrough("c", "C", { owner_id: "x", can_delete: false });
    expect(deleteModeFor([own], USER)).toBe("archive");
    expect(deleteModeFor([other], USER)).toBe("forever");
    expect(deleteModeFor([own, other], USER)).toBe("mixed");
    expect(deleteModeFor([own, locked], USER)).toBe("off");
    // Started in the desktop app, not on the server yet (KAL-997).
    setNewWalks([own]);
    expect(deleteModeFor([own], USER)).toBe("forever");
    expect(deleteModeFor([own, { ...own, id: "sent" }], USER)).toBe("mixed");
    setNewWalks([]);
  });
});

describe("delete forever in chunks (D13)", () => {
  it("sends 50 ids as 20, 20 and 10, and adds up a chunk that fails", async () => {
    const ids = Array.from({ length: 50 }, (_, index) => `id-${index}`);
    const remove = vi.fn(async (chunk: string[]) => (chunk[0] === "id-20"
      ? { ok: false as const, reason: "Not allowed." }
      : { ok: true as const, deleted: chunk.length }));
    const result = await deleteWalkthroughsInChunks(ids, remove);
    expect(remove.mock.calls.map(([chunk]) => chunk.length)).toEqual([20, 20, 10]);
    expect(result.deleted).toHaveLength(30);
    expect(result.failed).toEqual(ids.slice(20, 40));
    expect(result.reason).toBe("Not allowed.");
  });
});

describe("Undo on a toast (D10)", () => {
  it("runs once however fast it is clicked", () => {
    const undo = vi.fn();
    function Show() {
      const toast = useHomeToast();
      return (
        <>
          <button type="button" onClick={() => toast.show({ text: "Moved to Archive", undo })}>show</button>
          {toast.node}
        </>
      );
    }
    render(<Show />);
    fireEvent.click(screen.getByRole("button", { name: "show" }));
    const button = within(screen.getByTestId("home-toast")).getByRole("button", { name: "Undo" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(undo).toHaveBeenCalledTimes(1);
  });
});

describe("the Move/Copy picker (P1, D3, D6)", () => {
  const list = async () => ({
    projects: [
      { id: "p1", name: "Lobby", role: "editor" },
      { id: "p2", name: "Roof", role: "editor" },
      { id: "p3", name: "Annex", role: "editor" },
    ],
    previousOffset: null,
    nextOffset: null,
  });

  const many = async () => ({
    projects: Array.from({ length: 9 }, (_, at) => ({ id: `p${at + 1}`, name: `Project ${at + 1}`, role: "editor" })),
    previousOffset: null,
    nextOffset: null,
  });

  it("has a search over the list, as Survey's, and opens on it", async () => {
    render(<MoveToProjectDialog count={1} initialMode="move" onConfirm={vi.fn()} onClose={vi.fn()} loadProjects={many} />);
    const search = await screen.findByRole("searchbox", { name: "Search projects" });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "project 7" } });
    expect(screen.getAllByRole("option").map((item) => item.textContent)).toEqual(["Project 7"]);
    cleanup();
    render(<MoveToProjectDialog count={1} initialMode="move" onConfirm={vi.fn()} onClose={vi.fn()} loadProjects={list} />);
    await screen.findByRole("option", { name: "Roof" });
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search projects" }));
  });

  it("takes the focus on its search on a desktop, and the list behind takes no keys", async () => {
    stubPhoneMedia(false);
    render(<Home startSelectMode />);
    fireEvent.click(card("a"));
    const bar = screen.getByRole("toolbar", { name: "Selection actions" });
    await act(async () => {
      fireEvent.click(within(bar).getByRole("button", { name: "Move" }));
    });
    const dialog = screen.getByTestId("move-to-project-dialog");
    expect(document.activeElement).toBe(within(dialog).getByRole("searchbox", { name: "Search projects" }));
    // Cmd+A on the page while the picker is open picks nothing behind it.
    fireEvent.keyDown(window, { key: "a", metaKey: true });
    expect([...document.querySelectorAll("[data-walkthrough-card][data-selected='true']")]).toHaveLength(1);
  });

  it("names every project a Move from Documents leaves (D6)", async () => {
    render(
      <MoveToProjectDialog count={1} itemName="Alpha" initialMode="move" leavingProjectIds={["p1", "p2", "p3"]}
        onConfirm={vi.fn()} onClose={vi.fn()} loadProjects={list} />,
    );
    await screen.findByRole("option", { name: "Roof" });
    expect(screen.getByTestId("move-to-project-line").textContent)
      .toBe("Moves the document into the chosen project.Also leaves: Lobby, Roof and Annex");
    fireEvent.click(screen.getByRole("option", { name: "Roof" }));
    expect(screen.getByTestId("move-to-project-also").textContent).toBe("Also leaves: Lobby and Annex");
    fireEvent.click(screen.getByRole("radio", { name: "Copy" }));
    expect(screen.queryByTestId("move-to-project-also")).toBeNull();
  });

  it("says a Move from a project's own list leaves only that project", () => {
    const line = "Moves the document into the chosen project.";
    expect(changeProjectLine("move", ["Lobby"])).toEqual({ line, also: null });
    expect(changeProjectLine("move", [])).toEqual({ line, also: null });
    expect(changeProjectLine("move", [], 2).line).toBe("Moves the documents into the chosen project.");
    expect(changeProjectLine("copy", ["Lobby"]).line)
      .toBe("Copies the document into the chosen project; the original stays where it is.");
    expect(changeProjectLine("copy", ["Lobby"], 2)).toEqual({
      line: "Copies the documents into the chosen project; originals stay where they are.", also: null,
    });
  });

  it("is the phone's bottom sheet on a phone, with Move here pinned at its foot (P1)", async () => {
    stubPhoneMedia(true);
    const onClose = vi.fn();
    render(
      <MoveToProjectDialog count={2} initialMode="move" onConfirm={vi.fn()} onClose={onClose} loadProjects={many} />,
    );
    const sheet = await screen.findByTestId("move-to-project-dialog");
    expect(sheet.className).toContain("phone-sheet");
    expect(sheet.querySelector(".phone-sheet__foot")?.textContent).toContain("Move here");
    expect((await within(sheet).findByRole("searchbox", { name: "Search projects" })).className).toContain("phone:text-[16px]");
    fireEvent.click(within(sheet).getByRole("button", { name: "Close move or copy to a project" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the drop list under Projects (D8)", () => {
  it("reads the projects again on every drag, so one deleted since is never offered", async () => {
    let names = ["Lobby", "Roof"];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      projects: names.map((name, index) => ({ id: `p${index}`, name, role: "editor" })),
      nextOffset: null, previousOffset: null,
    })));
    forgetDropProjects();
    render(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={0} walkthroughCount={2} />);
    act(() => documentDrag.start({ ids: ["a"], drop: vi.fn() }));
    expect(await within(await screen.findByTestId("project-drop-list")).findByText("Lobby")).toBeTruthy();
    act(() => documentDrag.end());
    // Lobby went to Archive (in Survey, say) between two drags.
    names = ["Roof"];
    act(() => documentDrag.start({ ids: ["a"], drop: vi.fn() }));
    const list = await screen.findByTestId("project-drop-list");
    await vi.waitFor(() => expect(within(list).queryByText("Lobby")).toBeNull());
    expect(within(list).getByText("Roof")).toBeTruthy();
    act(() => documentDrag.end());
  });
});
