// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { desktopHooks } from "@/lib/desktop/desktop-app";
import { setNewWalks } from "@/lib/desktop/new-walk-list";
import type { Walkthrough } from "./home/home-types";
import { HomeTabContent } from "./home-tab-content";

const mockDelete = vi.fn();
const mockRefresh = vi.fn();
const mockDispatchEvent = vi.fn();

vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: (ids: string[]) => mockDelete(ids),
  renameWalkthroughAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./home/settings-view", () => ({ SettingsView: () => null }));
vi.mock("./templates-panel", () => ({ TemplatesPanel: () => null }));
vi.mock("./upload-progress-overlay", () => ({ UploadProgressOverlay: () => null }));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/lib/walkthrough-events", () => ({
  addWalkthroughEventListener: () => () => undefined,
  dispatchWalkthroughEvent: (...args: unknown[]) => mockDispatchEvent(...args),
  walkthroughHomeStatDeltaEventTypes: [],
}));
// A thin Home: the list's names, the notices, and the two ways to delete.
vi.mock("./home/home-index", () => ({
  HomeIndex: (props: {
    walkthroughs: Walkthrough[];
    deleteError: string | null;
    actionNotice: { text: string } | null;
    onWalkthroughAction: (action: "delete", w: Walkthrough) => void;
    onEnterSelectMode: () => void;
    onToggleSelect: (id: string) => void;
    onDeleteSelected: () => void;
  }) => (
    <div>
      <ul data-testid="names">
        {props.walkthroughs.map((w) => (
          <li key={w.id}>
            {w.name}
            <button type="button" onClick={() => props.onWalkthroughAction("delete", w)}>
              Delete {w.name}
            </button>
            <button type="button" onClick={() => props.onToggleSelect(w.id)}>
              Pick {w.name}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={props.onEnterSelectMode}>Select</button>
      <button type="button" onClick={props.onDeleteSelected}>Delete picked</button>
      {props.actionNotice ? <p role="status">{props.actionNotice.text}</p> : null}
      {props.deleteError ? <p role="alert">Couldn’t delete: {props.deleteError}</p> : null}
    </div>
  ),
}));

let n = 0;
function walk(name: string): Walkthrough {
  n += 1;
  return { id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`, name, address: null, status: "field-ready", updated_at: "2026-11-25T15:53:50Z" };
}

function homeProps(walkthroughs: Walkthrough[]) {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-11-25T16:00:00Z"),
    user: {
      id: "user-1", email: "muse@example.com", verifiedDeletionEmail: null, displayName: "Muse",
      preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free" as const, billingPlanId: "free" as const,
    },
    walkthroughs,
    initialWalkthroughPageInfo: { hasNextPage: false, nextCursor: null },
    templates: [],
    initialWorkspace: null,
  };
}

const names = () => [...screen.getByTestId("names").querySelectorAll("li")].map((li) => li.firstChild?.textContent);

async function confirmDelete() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  });
}

afterEach(() => {
  cleanup();
  mockDelete.mockReset();
  mockRefresh.mockReset();
  mockDispatchEvent.mockReset();
});

describe("walks the server doesn't have yet (KAL-997)", () => {
  afterEach(() => {
    act(() => setNewWalks([]));
    delete desktopHooks.dropNewWalk;
  });

  it("shows them on top, and reads Home again once they are sent", async () => {
    const a = walk("sent before");
    const waiting = walk("started offline");
    render(<HomeTabContent {...homeProps([a])} />);
    await act(async () => setNewWalks([waiting]));
    expect(names()).toEqual(["started offline", "sent before"]);
    expect(mockRefresh).not.toHaveBeenCalled();
    await act(async () => setNewWalks([]));
    expect(names()).toEqual(["started offline", "sent before"]);
    expect(mockRefresh).toHaveBeenCalledOnce();
  });

  it("deletes one here, without the server", async () => {
    const waiting = walk("started offline");
    desktopHooks.dropNewWalk = vi.fn(async () => setNewWalks([]));
    setNewWalks([waiting]);
    render(<HomeTabContent {...homeProps([])} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete started offline" }));
    await confirmDelete();
    expect(desktopHooks.dropNewWalk).toHaveBeenCalledWith(waiting.id);
    expect(mockDelete).not.toHaveBeenCalled();
    expect(names()).toEqual([]);
  });
});

describe("deleting from Home", () => {
  it("shows that it is working, then takes the walkthrough off the list", async () => {
    const a = walk("test-plan-a101");
    let finish: (value: unknown) => void = () => undefined;
    mockDelete.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    render(<HomeTabContent {...homeProps([a])} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete test-plan-a101" }));
    await confirmDelete();
    expect(screen.getByRole("status").textContent).toBe("Deleting “test-plan-a101”…");
    await act(async () => finish({ ok: true, deleted: 1 }));
    expect(names()).toEqual([]);
    expect(screen.getAllByRole("status").at(-1)!.textContent).toBe("Deleted");
  });

  it("says so when the request itself fails, instead of closing on nothing", async () => {
    const a = walk("test-plan-a101");
    mockDelete.mockRejectedValueOnce(new Error("Failed to fetch"));
    render(<HomeTabContent {...homeProps([a])} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete test-plan-a101" }));
    await confirmDelete();
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn’t delete: We can’t reach the server. Check your connection and try again.",
    );
    expect(names()).toEqual(["test-plan-a101"]);
  });

  it("keeps a deleted walkthrough off when an older Home list arrives again", async () => {
    const a = walk("test-plan-a101");
    const b = walk("Other walk");
    mockDelete.mockResolvedValueOnce({ ok: true, deleted: 1 });
    const view = render(<HomeTabContent {...homeProps([a, b])} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete test-plan-a101" }));
    await confirmDelete();
    expect(names()).toEqual(["Other walk"]);
    // A cached Home (router or tab shell) still names it.
    await act(async () => {
      view.rerender(<HomeTabContent {...homeProps([{ ...a }, { ...b }])} />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(names()).toEqual(["Other walk"]);
  });

  it("takes Select mode's picks off the list, already deleted ones too", async () => {
    const a = walk("test-plan-a101");
    const b = walk("Second walk");
    mockDelete.mockResolvedValueOnce({ ok: true, deleted: 2, alreadyDeleted: [a.id] });
    render(<HomeTabContent {...homeProps([a, b])} />);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick test-plan-a101" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick Second walk" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete picked" }));
    await confirmDelete();
    expect(mockDelete).toHaveBeenCalledWith([a.id, b.id]);
    expect(names()).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mockDispatchEvent).toHaveBeenCalledWith("walkthrough.close", { walkthroughId: a.id });
    expect(mockDispatchEvent).toHaveBeenCalledWith("walkthrough.close", { walkthroughId: b.id });
  });
});
