// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import type { Walkthrough } from "./home/home-types";
import { flushPendingWalkthroughRenames } from "@/lib/walkthrough-rename-outbox";
import { HomeTabContent } from "./home-tab-content";

const mockRename = vi.fn();
const mockRefresh = vi.fn();
const mockAnnounceRename = vi.fn();
let renamedListener: ((event: { detail: { walkthroughId: string; name: string } }) => void) | null =
  null;

vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: vi.fn(),
  renameWalkthroughAction: (input: unknown) => mockRename(input),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./home/settings-view", () => ({ SettingsView: () => null }));
vi.mock("./templates-panel", () => ({ TemplatesPanel: () => null }));
vi.mock("./upload-progress-overlay", () => ({ UploadProgressOverlay: () => null }));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/lib/walkthrough-rename-sync", () => ({
  announceWalkthroughRename: (...args: unknown[]) => mockAnnounceRename(...args),
  withRecentWalkthroughRenames: <T,>(list: T[]) => list,
}));
vi.mock("@/lib/walkthrough-events", () => ({
  addWalkthroughEventListener: (
    eventType: string,
    listener: (event: { detail: { walkthroughId: string; name: string } }) => void,
  ) => {
    if (eventType === "walkthrough.renamed") renamedListener = listener;
    return () => {
      if (eventType === "walkthrough.renamed" && renamedListener === listener) {
        renamedListener = null;
      }
    };
  },
  dispatchWalkthroughEvent: vi.fn(),
  walkthroughHomeStatDeltaEventTypes: [],
}));
vi.mock("./home/home-index", () => ({
  HomeIndex: (props: {
    walkthroughs: Walkthrough[];
    onWalkthroughAction: (action: "rename", w: Walkthrough) => void;
  }) => (
    <ul data-testid="names">
      {props.walkthroughs.map((w) => (
        <li key={w.id}>
          <span>{w.name}</span>
          <button type="button" onClick={() => props.onWalkthroughAction("rename", w)}>
            Rename {w.name}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

function homeProps(walkthroughs: Walkthrough[]) {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-11-25T16:00:00Z"),
    user: {
      id: "user-1",
      email: "tester@example.com",
      verifiedDeletionEmail: null,
      displayName: "Tester",
      preferences: DEFAULT_USER_PREFERENCES,
      accountPlan: "free" as const,
      billingPlanId: "free" as const,
    },
    walkthroughs,
    initialWalkthroughPageInfo: { hasNextPage: false, nextCursor: null },
    templates: [],
    initialWorkspace: null,
  };
}

afterEach(() => {
  cleanup();
  mockRename.mockReset();
  mockRefresh.mockReset();
  mockAnnounceRename.mockReset();
  renamedListener = null;
});

describe("renaming from Home after a cross-tab conflict", () => {
  it("protects the other tab's rename on first save, then adopts the current name for the next save", async () => {
    const walk: Walkthrough = {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Original Walk",
      address: null,
      status: "field-ready",
      updated_at: "2026-11-25T15:53:50Z",
    };

    mockRename
      .mockResolvedValueOnce({
        ok: false,
        currentName: "Renamed In Tab B",
        reason:
          "This walk was renamed to \u201cRenamed In Tab B\u201d somewhere else, so your rename wasn\u2019t saved. Rename it again if you still want to.",
      })
      .mockResolvedValueOnce({
        ok: true,
        updatedAt: "2026-11-25T16:01:00Z",
      });

    render(<HomeTabContent {...homeProps([walk])} />);

    // Tab A opens Rename and types a new name without saving.
    fireEvent.click(screen.getByRole("button", { name: "Rename Original Walk" }));
    const input = screen.getByLabelText("Document name");
    fireEvent.change(input, { target: { value: "Tab A Draft" } });

    // Tab B renames the walkthrough and syncs it to Tab A's Home card.
    act(() => {
      renamedListener?.({
        detail: { walkthroughId: walk.id, name: "Renamed In Tab B" },
      });
    });
    expect(screen.getByText("Renamed In Tab B")).toBeTruthy();

    // First save in Tab A still sends the original expectedName so Tab B's rename is protected.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(mockRename).toHaveBeenNthCalledWith(1, {
      walkthroughId: walk.id,
      name: "Tab A Draft",
      expectedName: "Original Walk",
    });
    expect(screen.getByRole("alert").textContent).toContain("Renamed In Tab B");

    // User revises the name and saves again without closing the dialog.
    fireEvent.change(screen.getByLabelText("Document name"), {
      target: { value: "Deliberate Final Name" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(mockRename).toHaveBeenNthCalledWith(2, {
      walkthroughId: walk.id,
      name: "Deliberate Final Name",
      expectedName: "Renamed In Tab B",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Deliberate Final Name")).toBeTruthy();
  });
});

describe("renaming from Home with no connection (#1029)", () => {
  it("closes on the new name, keeps it on this device, and sends it when the connection is back", async () => {
    window.localStorage.clear();
    const walk: Walkthrough = {
      id: "00000000-0000-4000-8000-000000000002",
      name: "P27ZIG307e walk",
      address: null,
      status: "field-ready",
      updated_at: "2026-11-25T15:53:50Z",
    };
    mockRename
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, updatedAt: "2026-11-25T16:01:00Z" });

    render(<HomeTabContent {...homeProps([walk])} />);
    fireEvent.click(screen.getByRole("button", { name: "Rename P27ZIG307e walk" }));
    fireEvent.change(screen.getByLabelText("Document name"), { target: { value: "P27-OFF-WALK" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    // Not stuck on "Saving…": the dialog closes and the card shows the new name.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("P27-OFF-WALK")).toBeTruthy();
    expect(mockRename).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await flushPendingWalkthroughRenames();
    });
    expect(mockRename).toHaveBeenNthCalledWith(2, {
      walkthroughId: walk.id,
      name: "P27-OFF-WALK",
      expectedName: "P27ZIG307e walk",
    });
    expect(window.localStorage.getItem("walkthru:pending-walk-renames")).toBeNull();
  });
});
