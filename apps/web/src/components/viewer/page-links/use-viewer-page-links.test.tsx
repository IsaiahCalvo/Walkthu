// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { PageLink } from "@/lib/indoor-page-links";
import type { SheetEntry } from "../floor-rail-model";
import type { PageLinkLocalResult, PageLinkLocalScope } from "./page-link-local-store";
import { useViewerPageLinks } from "./use-viewer-page-links";

const backend = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), resetStale: vi.fn(), scopes: [] as unknown[] }));
vi.mock("./page-link-local-store", () => ({
  PageLinkLocalStore: class {
    constructor(private readonly scope: PageLinkLocalScope) { backend.scopes.push({ ...scope }); }
    // Reproduce the real store's public-view guard separately from the mocked database operations.
    load(pages: unknown) { return this.scope.readOnly ? Promise.resolve({ status: "readonly", persistence: "device-only" }) : backend.load(pages); }
    save(pages: unknown, links: unknown, version: number) { return this.scope.readOnly ? Promise.resolve({ status: "readonly", persistence: "device-only" }) : backend.save(pages, links, version); }
    resetStale(pages: unknown, version: number) { return this.scope.readOnly ? Promise.resolve({ status: "readonly", persistence: "device-only" }) : backend.resetStale(pages, version); }
  },
}));

type Props = Parameters<typeof useViewerPageLinks>[0];
const missing = (): PageLinkLocalResult => ({ status: "missing", version: 0, links: [], persistence: "device-only" });
const loaded = (version: number, links: PageLink[] = []): PageLinkLocalResult => ({ status: "loaded", version, links, persistence: "device-only" });
const failed = (status: "unavailable" | "quota"): PageLinkLocalResult => ({ status, reason: "authored-storage-failure", persistence: "device-only" });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
const floor: FloorRecord = { id: "floor-doc", name: "Plan", level_index: 0, active_asset_id: "asset-v1",
  floor_assets: [{ id: "asset-v1", kind: "floor_plan", format: "pdf", storage_path: "fixture/plan.pdf",
    original_filename: "fixture.pdf", width: null, height: null, signedUrl: "https://example.test/fixture?version=one" }] };
const sheets: SheetEntry[] = [0, 1].map(pageIndex => ({ key: `floor-doc:${pageIndex}`, floorId: "floor-doc", pageIndex,
  sheetNumber: pageIndex + 1, title: `Sheet ${pageIndex + 1}`, nodeCount: 0, thumbnailHint: "PDF", assetFormat: "pdf",
  signedUrl: floor.floor_assets[0].signedUrl }));
const link: PageLink = { from: "floor-doc:0", to: "floor-doc:1", side: "right", fromAssetId: "asset-v1",
  toAssetId: "asset-v1", status: "pending-floor" };
function props(changes: Partial<Props> = {}): Props {
  return { walkthroughId: "fixture-walkthrough", ownerId: "fixture-owner", sheets, floors: [floor],
    pdfPageCounts: { "floor-doc": 2 }, pdfMetadataAssets: { "floor-doc": "asset-v1" },
    sourceKey: sheets[0].key, enabled: true, open: false, setOpen: vi.fn(), viewportRef: { current: null },
    cancelNavigation: vi.fn(), captureView: () => vi.fn(), ...changes };
}
const render = (initialProps: Props = props()) => renderHook(current => useViewerPageLinks(current), { initialProps });
beforeEach(() => {
  backend.load.mockReset().mockResolvedValue(missing());
  backend.save.mockReset().mockImplementation(async (_pages, next: PageLink[], version: number) =>
    ({ status: "saved", version: version + 1, links: structuredClone(next), persistence: "device-only" }));
  backend.resetStale.mockReset().mockResolvedValue({ status: "saved", version: 2, links: [], persistence: "device-only" });
  backend.scopes.length = 0;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("viewer page-link persistence lifecycle", () => {
  it("keeps graph storage independent from level changes and retains known conflicts for review", async () => {
    backend.load.mockResolvedValue(loaded(1, [link]));
    const initial = props({ physicalFloors: { "floor-doc:0": { id: "ground", label: "Ground" }, "floor-doc:1": { id: "upper", label: "Upper" } } });
    const hook = render(initial); await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    expect(hook.result.current.links).toHaveLength(1);
    expect(hook.result.current.links[0].status).toBe("pending-floor");
    expect(backend.load.mock.calls[0][0].every((page: { physicalFloorId: string | null }) => page.physicalFloorId === null)).toBe(true);
    hook.rerender({ ...initial, physicalFloors: { "floor-doc:0": { id: "ground", label: "Ground" }, "floor-doc:1": { id: "ground", label: "Ground" } } });
    expect(hook.result.current.links[0].status).toBe("confirmed"); expect(backend.load).toHaveBeenCalledTimes(1);
    act(() => hook.result.current.setLinks(hook.result.current.links));
    await waitFor(() => expect(backend.save).toHaveBeenCalledTimes(1));
    expect(backend.save.mock.calls[0][1][0].status).toBe("pending-floor");
  });

  it("waits for positive page counts and metadata proof for the actual current PDF asset", async () => {
    const initial = props({ pdfPageCounts: {}, pdfMetadataAssets: {} });
    const hook = render(initial);
    expect(backend.load).not.toHaveBeenCalled();
    expect(hook.result.current.persistence.editable).toBe(false);
    act(() => { hook.result.current.setLinks([link]); hook.result.current.persistence.resetStale(); });
    expect(backend.save).not.toHaveBeenCalled(); expect(backend.resetStale).not.toHaveBeenCalled();
    hook.rerender({ ...initial, pdfPageCounts: { "floor-doc": 2 }, pdfMetadataAssets: { "floor-doc": "older-asset" } });
    expect(backend.load).not.toHaveBeenCalled();
    hook.rerender({ ...initial, pdfPageCounts: { "floor-doc": 2 }, pdfMetadataAssets: { "floor-doc": "asset-v1" } });
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    expect(backend.load).toHaveBeenCalledTimes(1);
    expect(backend.load.mock.calls[0][0]).toHaveLength(2);
  });

  it.each([0, -1, NaN, Infinity, 1.5])("does not accept invalid PDF count %s as metadata readiness", count => {
    const hook = render(props({ pdfPageCounts: { "floor-doc": count } }));
    expect(backend.load).not.toHaveBeenCalled();
    expect(hook.result.current.persistence.editable).toBe(false);
  });

  it("requires metadata readiness for every active PDF while image plans need no PDF proof", async () => {
    const otherFloor: FloorRecord = { ...floor, id: "second-doc", active_asset_id: "second-asset",
      floor_assets: [{ ...floor.floor_assets[0], id: "second-asset" }] };
    const moreSheets = [...sheets, { ...sheets[0], key: "second-doc:0", floorId: "second-doc", sheetNumber: 3 }];
    const initial = props({ floors: [floor, otherFloor], sheets: moreSheets });
    const hook = render(initial);
    expect(backend.load).not.toHaveBeenCalled();
    hook.rerender({ ...initial, pdfPageCounts: { "floor-doc": 2, "second-doc": 1 },
      pdfMetadataAssets: { "floor-doc": "asset-v1", "second-doc": "second-asset" } });
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    expect(backend.load).toHaveBeenCalledTimes(1);
    hook.unmount(); backend.load.mockClear();
    const image = { ...floor, floor_assets: [{ ...floor.floor_assets[0], format: "jpeg" }] };
    const imageHook = render(props({ floors: [image], sheets: [sheets[0]], pdfPageCounts: {}, pdfMetadataAssets: {} }));
    await waitFor(() => expect(imageHook.result.current.persistence.editable).toBe(true));
    expect(backend.load).toHaveBeenCalledTimes(1);
  });

  it("blocks edits throughout initial and explicit reload promises, then uses the loaded revision", async () => {
    const first = deferred<PageLinkLocalResult>(); backend.load.mockReturnValueOnce(first.promise);
    const hook = render();
    act(() => hook.result.current.setLinks([link]));
    expect(backend.save).not.toHaveBeenCalled();
    await act(async () => { first.resolve(loaded(3)); });
    expect(hook.result.current.persistence.editable).toBe(true);
    const reload = deferred<PageLinkLocalResult>(); backend.load.mockReturnValueOnce(reload.promise);
    act(() => hook.result.current.persistence.reload());
    expect(hook.result.current.persistence.editable).toBe(false);
    act(() => hook.result.current.setLinks([link]));
    expect(backend.save).not.toHaveBeenCalled();
    await act(async () => { reload.resolve(loaded(7)); });
    await act(async () => { hook.result.current.setLinks([link]); });
    expect(backend.save).toHaveBeenCalledWith(expect.any(Array), [link], 7);
  });

  it("ignores a late load from an old owner/walkthrough scope", async () => {
    const old = deferred<PageLinkLocalResult>(), current = deferred<PageLinkLocalResult>();
    backend.load.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const initial = props(); const hook = render(initial);
    hook.rerender({ ...initial, ownerId: "new-owner", walkthroughId: "new-walkthrough" });
    await act(async () => { current.resolve(loaded(8, [link])); });
    expect(hook.result.current.links).toEqual([link]);
    await act(async () => { old.resolve(loaded(99, [])); });
    expect(hook.result.current.links).toEqual([link]);
    await act(async () => { hook.result.current.setLinks([]); });
    expect(backend.save).toHaveBeenCalledWith(expect.any(Array), [], 8);
  });

  it("ignores an old-scope save and clears saving when the new scope finishes loading", async () => {
    backend.load.mockResolvedValueOnce(loaded(1));
    const pendingSave = deferred<PageLinkLocalResult>(); backend.save.mockReturnValueOnce(pendingSave.promise);
    const initial = props(); const hook = render(initial);
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    act(() => hook.result.current.setLinks([link]));
    expect(hook.result.current.persistence.status).toBe("saving");
    hook.rerender({ ...initial, walkthroughId: "other-walkthrough" });
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    await act(async () => { pendingSave.resolve({ status: "saved", version: 2, links: [link], persistence: "device-only" }); });
    expect(hook.result.current.links).toEqual([]);
    expect(hook.result.current.persistence.status).toBe("missing");
    await act(async () => { hook.result.current.setLinks([link]); });
    expect(backend.save).toHaveBeenLastCalledWith(expect.any(Array), [link], 0);
  });

  it("preserves a session-only quota draft across node/title/signed URL refresh without reloading topology", async () => {
    backend.load.mockResolvedValue(failed("unavailable")); backend.save.mockResolvedValue(failed("quota"));
    const initial = props(); const hook = render(initial);
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    await act(async () => { hook.result.current.setLinks([link]); });
    expect(hook.result.current.links).toEqual([link]);
    expect(hook.result.current.persistence.status).toBe("quota");
    hook.rerender({ ...initial,
      sheets: initial.sheets.map(sheet => ({ ...sheet, title: "Refreshed title", nodeCount: 7, signedUrl: "https://example.test/fixture?version=two" })),
      floors: initial.floors.map(value => ({ ...value, floor_assets: value.floor_assets.map(asset => ({ ...asset, signedUrl: "https://example.test/fixture?version=two" })) })),
    });
    await act(async () => {});
    expect(backend.load).toHaveBeenCalledTimes(1);
    expect(hook.result.current.links).toEqual([link]);
    expect(hook.result.current.persistence.status).toBe("quota");
  });

  it("preserves the same-scope session draft when an explicit reload remains unavailable", async () => {
    backend.load.mockResolvedValue(failed("unavailable")); backend.save.mockResolvedValue(failed("quota"));
    const hook = render();
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    await act(async () => { hook.result.current.setLinks([link]); });
    const pending = deferred<PageLinkLocalResult>(); backend.load.mockReturnValueOnce(pending.promise);
    act(() => hook.result.current.persistence.reload());
    expect(hook.result.current.persistence.editable).toBe(false);
    await act(async () => { pending.resolve(failed("unavailable")); });
    expect(hook.result.current.links).toEqual([link]);
    expect(hook.result.current.persistence.status).toBe("unavailable");
  });

  it("does not apply a conflicting draft and waits for an explicit reload before accepting another edit", async () => {
    backend.load.mockResolvedValueOnce(loaded(1, [link]));
    backend.save.mockResolvedValueOnce({ status: "conflict", version: 2, persistence: "device-only" });
    const hook = render();
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    await act(async () => { hook.result.current.setLinks([]); });
    expect(hook.result.current.links).toEqual([link]);
    expect(hook.result.current.persistence.status).toBe("conflict");
    expect(hook.result.current.persistence.editable).toBe(false);
    act(() => hook.result.current.setLinks([])); expect(backend.save).toHaveBeenCalledTimes(1);
    backend.load.mockResolvedValueOnce(loaded(2));
    act(() => hook.result.current.persistence.reload());
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    await act(async () => { hook.result.current.setLinks([link]); });
    expect(backend.save).toHaveBeenLastCalledWith(expect.any(Array), [link], 2);
  });

  it("does not load/reset/write for a replaced PDF until its own metadata proof arrives", async () => {
    const hook = render();
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    const revisedFloor = { ...floor, active_asset_id: "asset-v2", floor_assets: [{ ...floor.floor_assets[0], id: "asset-v2" }] };
    const revised = props({ floors: [revisedFloor] });
    hook.rerender(revised);
    expect(hook.result.current.persistence.editable).toBe(false);
    act(() => { hook.result.current.setLinks([]); hook.result.current.persistence.resetStale(); });
    expect(backend.load).toHaveBeenCalledTimes(1);
    expect(backend.save).not.toHaveBeenCalled(); expect(backend.resetStale).not.toHaveBeenCalled();
    backend.load.mockResolvedValueOnce({ status: "stale-assets", reason: "asset-replaced", version: 4, persistence: "device-only" });
    hook.rerender({ ...revised, pdfMetadataAssets: { "floor-doc": "asset-v2" } });
    await waitFor(() => expect(hook.result.current.persistence.status).toBe("stale-assets"));
    expect(backend.resetStale).not.toHaveBeenCalled();
    await act(async () => { hook.result.current.persistence.resetStale(); });
    expect(backend.resetStale).toHaveBeenCalledWith(expect.any(Array), 4);
  });

  it("does not touch the storage backend in readonly even if write/reset callbacks are called", async () => {
    const hook = render(props({ enabled: false }));
    await act(async () => {});
    act(() => { hook.result.current.setLinks([link]); hook.result.current.persistence.resetStale(); hook.result.current.persistence.reload(); });
    await act(async () => {});
    expect(backend.load).not.toHaveBeenCalled(); expect(backend.save).not.toHaveBeenCalled(); expect(backend.resetStale).not.toHaveBeenCalled();
    expect(backend.scopes.every(value => (value as PageLinkLocalScope).readOnly)).toBe(true);
    expect(hook.result.current.persistence.editable).toBe(false);
  });

  it("serializes immediate repeated edits while a save is unresolved", async () => {
    const pending = deferred<PageLinkLocalResult>(); backend.save.mockReturnValueOnce(pending.promise);
    const hook = render();
    await waitFor(() => expect(hook.result.current.persistence.editable).toBe(true));
    act(() => { hook.result.current.setLinks([link]); hook.result.current.setLinks([]); });
    expect(backend.save).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve({ status: "saved", version: 1, links: [link], persistence: "device-only" }); });
    expect(hook.result.current.links).toEqual([link]);
  });
});
