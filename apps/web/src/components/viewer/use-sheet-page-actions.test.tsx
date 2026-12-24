// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SOURCE_PAGE_INDEX, pageOrderKey, type PageOrderReference } from "@/lib/page-order";
import type { FloorRecord } from "@/lib/walkthroughs";
import { usePageOrderLayout, useSheetPageActions } from "./use-sheet-page-actions";
import { useViewerPageOrder } from "./use-viewer-page-order";

const history = vi.hoisted(() => ({ commit: vi.fn(), request: vi.fn() }));
vi.mock("./viewer-history", () => ({ useViewerHistory: () => ({ commit: history.commit }) }));
vi.mock("./stroke-layer/undo-command-bus", () => ({ requestAnnotationHistory: history.request }));

const FLOOR = "00000000-0000-4000-8000-000000000001";
const ASSET = "00000000-0000-4000-8000-000000000002";
const WALK = "00000000-0000-4000-8000-000000000003";
const floors = [
  { id: FLOOR, name: "Set", level_index: 0, active_asset_id: ASSET, floor_assets: [{ id: ASSET, format: "pdf", signedUrl: "x", storage_path: "x", version: 1 }] },
] as unknown as FloorRecord[];
const key = (index: number) => `${FLOOR}:${index}`;
const added = (n: number) => MAX_SOURCE_PAGE_INDEX + n;

function open(initialOrder: PageOrderReference[] = []) {
  let revision = 0;
  const save = vi.fn(async ({ order }: { order: PageOrderReference[] }) => ({ ok: true as const, order, revision: ++revision }));
  const hook = renderHook(() => {
    const pageOrder = useViewerPageOrder({ walkthroughId: WALK, initialOrder, canEdit: true, save, copyPage: save });
    const layout = usePageOrderLayout(floors, COUNTS, pageOrder.order);
    return { layout, order: pageOrder.order, actions: useSheetPageActions({ walkthroughId: WALK, layout, enabled: true, ...pageOrder }) };
  });
  return { hook, save, shown: () => hook.result.current.layout.visibleKeys, actions: () => hook.result.current.actions! };
}
const COUNTS = { [FLOOR]: 3 };

describe("the Pages panel's page actions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("moves cut pages as one block, in one Undo step", async () => {
    const { actions, shown, save } = open();
    act(() => actions().onCutPages!([key(0), key(1)]));
    expect(actions().pageClipboard).toEqual({ keys: [key(0), key(1)], type: "cut" });
    await act(async () => void (await actions().onPastePages!(key(2), "after")));
    expect(shown()).toEqual([key(2), key(0), key(1)]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(history.commit).toHaveBeenCalledTimes(1);
    // What was cut is placed: nothing is left to paste.
    expect(actions().pageClipboard).toBeNull();
  });

  it("pastes copies in order beside a page, in one Undo step, and keeps them for the next paste", async () => {
    const { actions, shown, save } = open();
    act(() => actions().onCopyPages!([key(0), key(1)]));
    let made: string[] = [];
    await act(async () => { made = await actions().onPastePages!(key(2), "before"); });
    expect(made).toEqual([key(added(1)), key(added(2))]);
    expect(shown()).toEqual([key(0), key(1), key(added(1)), key(added(2)), key(2)]);
    expect(save).toHaveBeenCalledTimes(2);
    expect(history.commit).toHaveBeenCalledTimes(1);
    expect(history.commit.mock.calls[0]![1]).toMatchObject({ undo: [] });
    expect(actions().pageClipboard?.keys).toEqual([key(0), key(1)]);
  });

  it("gives each duplicated page its copy right after it, turned the same way", async () => {
    const { actions, shown, hook } = open();
    await act(async () => actions().onRotatePages!([key(0), key(2)], 1));
    await act(async () => void (await actions().onDuplicatePages!([key(0), key(2)])));
    expect(shown()).toEqual([key(0), key(added(1)), key(1), key(2), key(added(2))]);
    expect(hook.result.current.layout.rotations).toMatchObject({ [key(added(1))]: 90, [key(added(2))]: 90 });
    expect(actions().isPageTurned!(key(0))).toBe(true);
    await act(async () => actions().onResetPage!(key(0)));
    expect(actions().isPageTurned!(key(0))).toBe(false);
  });

  it("gives a blank page the shape the page beside it is shown in", async () => {
    const { actions, hook } = open();
    await act(async () => actions().onRotatePage!(key(1), -1));
    await act(async () => actions().onInsertBlankPage!(key(1), "after"));
    const blank = hook.result.current.order.find((page) => page.blank)!;
    expect(pageOrderKey(blank)).toBe(key(added(1)));
    expect(blank).toMatchObject({ rotation: 270, sourcePageIndex: 1 });
  });

  it("says which page was deleted, with Undo", async () => {
    const toasts: CustomEvent[] = [];
    const listen = (event: Event) => toasts.push(event as CustomEvent);
    window.addEventListener("app-toast", listen);
    const { actions } = open();
    await act(async () => actions().onDeletePages([key(1)]));
    expect(toasts[0]!.detail).toMatchObject({ message: "Deleted page 2", action: { label: "Undo" } });
    toasts[0]!.detail.action.onClick();
    expect(history.request).toHaveBeenCalledWith(WALK, "undo");
    await act(async () => actions().onDeletePages([key(0), key(2)]));
    // The last page stays.
    expect(toasts).toHaveLength(1);
    window.removeEventListener("app-toast", listen);
  });

  it("adds a template page below, and its copy and a later move keep the lines", async () => {
    const { hook, actions, shown } = open();
    await act(async () => actions().onInsertBlankPage!(key(0), "after", undefined, "cornell"));
    expect(shown()).toEqual([key(0), key(added(1)), key(1), key(2)]);
    await act(async () => void (await actions().onDuplicatePages!([key(added(1))])));
    await act(async () => actions().onMovePage(key(2), key(0), "before"));
    expect(hook.result.current.layout.addedPages).toMatchObject([
      { blank: true, paper: "cornell" },
      { blank: true, paper: "cornell" },
    ]);
  });
});
