// @vitest-environment jsdom
// KAL-931 final fix round: Documents' search, dialogs, deletes and focus.
import { useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import { deleteModeFor } from "./documents-bulk";
import { deleteWalkthroughsInChunks } from "./delete-in-chunks";
import { useHomeToast } from "./home-toast";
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
  });
});

describe("delete forever in chunks of 100 (D13)", () => {
  it("sends 250 ids as 100, 100 and 50, and adds up a chunk that fails", async () => {
    const ids = Array.from({ length: 250 }, (_, index) => `id-${index}`);
    const remove = vi.fn(async (chunk: string[]) => (chunk[0] === "id-100"
      ? { ok: false as const, reason: "Not allowed." }
      : { ok: true as const, deleted: chunk.length }));
    const result = await deleteWalkthroughsInChunks(ids, remove);
    expect(remove.mock.calls.map(([chunk]) => chunk.length)).toEqual([100, 100, 50]);
    expect(result.deleted).toHaveLength(150);
    expect(result.failed).toEqual(ids.slice(100, 200));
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
