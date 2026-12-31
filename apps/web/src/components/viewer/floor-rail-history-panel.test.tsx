// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkHistoryRow } from "./history/walk-history";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], since: [] as unknown[], asked: [] as Array<Record<string, unknown>>, failing: false, bringBack: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => {
      const asked: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: () => query,
        lt: (_: string, value: string) => ((asked.before = value), query),
        gte: (_: string, value: string) => ((asked.since = value), query),
        order: () => query,
        limit: async () => {
          mocks.asked.push(asked);
          if (mocks.failing) return { data: null, error: { message: "Failed to fetch" } };
          return { data: asked.since ? mocks.since : asked.before ? [] : mocks.rows, error: null };
        },
      };
      return query;
    },
  }),
}));
vi.mock("./history/restore-from-history", async (original) => ({
  ...(await original<typeof import("./history/restore-from-history")>()),
  bringBack: mocks.bringBack,
}));
vi.mock("@/app/actions/annotation-actions", () => ({ mutateSavedAnnotationsAction: vi.fn() }));
vi.mock("@/app/actions/media-actions", () => ({ restoreMediaAction: vi.fn() }));
vi.mock("@/app/actions/node-actions", () => ({ restoreNodeAction: vi.fn() }));

import { HistoryPanel } from "./floor-rail-history-panel";
import { publishMarkups } from "./markups/markups-store";
import type { AnnotationRecord } from "@/lib/walkthroughs";

const ENTRY = { key: "f1:1", floorId: "f1", pageIndex: 1, sheetNumber: 2, title: "Sheet 2" };
const line = (patch: Partial<WalkHistoryRow>): WalkHistoryRow => ({
  id: "r1",
  actor_id: "u1",
  actor_name: "Pat Doe",
  direction: "commit",
  floor_id: "f1",
  page_index: 1,
  scopes: [],
  action_type: "create",
  annotation_type: "rect",
  item_count: 1,
  mark_ids: ["m1"],
  detail: null,
  label: null,
  occurred_at: new Date(Date.now() - 60_000).toISOString(),
  ...patch,
});

const onJump = vi.fn();
const onShowMarks = vi.fn();
async function open(patch: Partial<Parameters<typeof HistoryPanel>[0]> = {}) {
  const view = render(
    <HistoryPanel
      walkthroughId="w"
      entries={[ENTRY] as never}
      nodes={[]}
      deviceFile={false}
      userId="u1"
      isActive
      onJump={onJump}
      onShowMarks={onShowMarks}
      {...patch}
    />,
  );
  if (vi.isFakeTimers()) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
  }
  return view;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  mocks.rows = [];
  mocks.since = [];
  mocks.asked = [];
  mocks.failing = false;
  mocks.bringBack.mockReset().mockResolvedValue(null);
  onJump.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("History in a walk (KAL-999)", () => {
  it("lists what people did, and a press goes to its page", async () => {
    mocks.rows = [line({})];
    await open();
    const shown = screen.getByTestId("history-line");
    expect(shown.textContent).toContain("added a rectangle");
    expect(shown.textContent).toContain("p. 2");
    expect(screen.getByText("1 entry")).toBeTruthy();
    fireEvent.click(shown);
    expect(onJump).toHaveBeenCalledWith("f1", 1);
    expect(shown.getAttribute("aria-selected")).toBe("true");
  });

  it("offers Restore on something still gone, and not once it is back", async () => {
    mocks.rows = [line({ id: "r2", action_type: "delete" }), line({ occurred_at: new Date(Date.now() - 600_000).toISOString() })];
    await open();
    const [gone] = screen.getAllByTestId("history-line");
    fireEvent.click(gone!);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Restore:/ }));
    });
    expect(mocks.bringBack).toHaveBeenCalledWith("w", expect.objectContaining({ id: "r2" }));
    cleanup();
    mocks.rows = [line({ id: "r3", action_type: "restore", occurred_at: new Date().toISOString() }), ...mocks.rows];
    await open();
    fireEvent.click(screen.getAllByTestId("history-line")[1]!);
    expect(screen.getByText("Back on the page now")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Restore:/ })).toBeNull();
  });

  it("goes back to the whole list after Restore, with the mark shown where it is", async () => {
    mocks.rows = [line({ id: "r2", action_type: "delete" })];
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Deleted" })[0]!);
    fireEvent.click(screen.getAllByTestId("history-line")[0]!);
    onShowMarks.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Restore:/ }));
    });
    expect(screen.getByRole("button", { name: "Everyone" }).getAttribute("aria-pressed")).toBe("true");
    expect(onShowMarks).not.toHaveBeenCalled();
    act(() =>
      publishMarkups(
        "w",
        {
          "f1:1": [{
            id: "m1", floorId: "f1", pageIndex: 1, clientId: "m1", kind: "pen",
            stroke: { points: [], color: "#ff0000", widthPx: 1, opacity: 1, shape: { kind: "rect" } },
          } as unknown as AnnotationRecord],
        },
        new Set(),
      ),
    );
    expect(onShowMarks).toHaveBeenCalledWith([expect.objectContaining({ id: "m1" })]);
  });

  it("puts one blue outline on the page a line is about, until Escape", async () => {
    vi.useRealTimers();
    const page = document.body.appendChild(document.createElement("div"));
    page.dataset.pageKey = "f1:1";
    publishMarkups(
      "w",
      {
        "f1:1": [{
          id: "m1", floorId: "f1", pageIndex: 1, clientId: "m1", kind: "pen",
          stroke: { points: [], color: "#ff0000", widthPx: 1, opacity: 1, shape: { kind: "rect" } },
        } as unknown as AnnotationRecord],
      },
      new Set(),
    );
    mocks.rows = [line({})];
    await open();
    const outline = () => document.querySelectorAll('[data-history-layer="highlight"]');
    fireEvent.click(await screen.findByTestId("history-line"));
    await waitFor(() => expect(outline()).toHaveLength(1));
    expect(page.querySelector("[data-svg-annotation-layer]")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("history-line").getAttribute("aria-selected")).toBe("false");
    await waitFor(() => expect(outline()).toHaveLength(0));
    page.remove();
  });

  it("asks only while it shows, and then only for what is new", async () => {
    mocks.rows = [line({})];
    const view = await open({ isActive: false });
    expect(mocks.asked).toHaveLength(0);
    view.unmount();
    await open();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(mocks.asked).toHaveLength(2);
    expect(mocks.asked[1]).toHaveProperty("since");
  });

  // The browser keeps your place in a list only while the line you are reading
  // stays the same element. Drawn anew, it slid down by each line that came in.
  it("keeps the line you are reading when a newer one comes in", async () => {
    mocks.rows = [line({ occurred_at: new Date(Date.now() - 3_600_000).toISOString() })];
    await open();
    const reading = screen.getByTestId("history-line");
    mocks.since = [line({ id: "r9", action_type: "delete", mark_ids: ["other"] })];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(screen.getAllByTestId("history-line")).toHaveLength(2);
    expect(reading.isConnected).toBe(true);
  });

  it("counts nothing while the first read has not come in", async () => {
    mocks.failing = true;
    const view = await open();
    expect(view.container.textContent).toContain("Couldn’t reach the server");
    expect(view.container.textContent).not.toContain("0 entries");
  });

  // As Survey's: tap a mark with History open and the list is that mark's own.
  const pick = async (...ids: string[]) => {
    const mark = (id: string) => ({
      id, floorId: "f1", pageIndex: 1, clientId: id, kind: "pen",
      stroke: { points: [], color: "#ff0000", widthPx: 1, opacity: 1, shape: { kind: "rect" } },
    }) as unknown as AnnotationRecord;
    act(() => publishMarkups("w", { "f1:1": [mark("m1"), mark("m2")] }, new Set(ids)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
  };

  it("shows a picked mark's own lines, until it is put down", async () => {
    await pick();
    mocks.rows = [line({ id: "r2", mark_ids: ["m2"], action_type: "delete" }), line({ occurred_at: new Date(Date.now() - 600_000).toISOString() })];
    await open();
    expect(screen.getAllByTestId("history-line")).toHaveLength(2);
    await pick("m1");
    expect(screen.getByTestId("history-mark-filter").textContent).toBe("Showing history for this rectangle");
    expect(screen.getByTestId("history-line").getAttribute("aria-selected")).toBe("true");
    await pick();
    expect(screen.queryByTestId("history-mark-filter")).toBeNull();
    expect(screen.getAllByTestId("history-line")).toHaveLength(2);
    await pick("m1");
    fireEvent.click(screen.getByRole("button", { name: "Clear: show all history" }));
    expect(screen.getAllByTestId("history-line")).toHaveLength(2);
  });

  it("keeps the whole list after a press on a line, which picks nothing", async () => {
    await pick();
    mocks.rows = [line({ id: "r2", mark_ids: ["m2"] }), line({ occurred_at: new Date(Date.now() - 600_000).toISOString() })];
    await open();
    fireEvent.click(screen.getAllByTestId("history-line")[1]!);
    expect(screen.queryByTestId("history-mark-filter")).toBeNull();
    expect(screen.getAllByTestId("history-line")).toHaveLength(2);
    await pick();
  });

  it("says why a file kept on this device has none", async () => {
    await open({ deviceFile: true });
    expect(screen.getByText(/History starts once this file is in an account/)).toBeTruthy();
    expect(mocks.asked).toHaveLength(0);
  });
});
