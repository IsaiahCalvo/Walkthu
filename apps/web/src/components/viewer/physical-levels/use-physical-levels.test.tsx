// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePhysicalLevels } from "./use-physical-levels";
const backend = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("./local-store", () => ({ PhysicalLevelStore: class { load = backend.load; save = backend.save; } }));
const sheets = [{ key: "doc:0", documentId: "doc", assetId: "asset", pageIndex: 0 }];
const input = { ownerId: "owner", walkthroughId: "walk", enabled: true, ready: true, sheets };
const empty = { levels: [], bindings: [] };
beforeEach(() => { backend.load.mockReset().mockResolvedValue({ status: "missing", version: 0, catalog: empty }); backend.save.mockReset().mockImplementation(async (_sheets, catalog, version) => ({ status: "saved", version: version + 1, catalog })); });
afterEach(cleanup);
describe("physical-level persistence lifecycle", () => {
  it("does not load disabled/public or metadata-incomplete scopes", async () => {
    const hook = renderHook(props => usePhysicalLevels(props), { initialProps: { ...input, enabled: false } });
    expect(backend.load).not.toHaveBeenCalled(); expect(hook.result.current.levels).toEqual([]);
    hook.rerender({ ...input, ready: false }); expect(backend.load).not.toHaveBeenCalled();
    hook.rerender(input); await waitFor(() => expect(hook.result.current.writable).toBe(true));
  });
  it("atomically creates and binds a named level without needing a stale render callback", async () => {
    const hook = renderHook(() => usePhysicalLevels(input)); await waitFor(() => expect(hook.result.current.writable).toBe(true));
    let id: string | null = null;
    await act(async () => { id = await hook.result.current.createLevel(" Ground ", "doc:0"); });
    expect(id).toMatch(/^physical-level-/); expect(hook.result.current.bindings["doc:0"]).toEqual({ id, label: "Ground" });
    expect(backend.save).toHaveBeenCalledTimes(1);
  });
  it("retains conflicts as unsaved, blocks overwriting until reload and retires late old-scope loads", async () => {
    let resolve!: (v: unknown) => void;
    backend.load.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const hook = renderHook(props => usePhysicalLevels(props), { initialProps: input });
    hook.rerender({ ...input, walkthroughId: "other" }); await waitFor(() => expect(hook.result.current.writable).toBe(true));
    await act(async () => { resolve({ status: "loaded", version: 1, catalog: { levels: [{ id: "old", label: "Old" }], bindings: [] } }); });
    expect(hook.result.current.levels).toEqual([]);
    backend.save.mockResolvedValueOnce({ status: "conflict", version: 2, catalog: empty });
    await act(async () => { expect(await hook.result.current.createLevel("Upper")).toBeNull(); });
    expect(hook.result.current.status).toBe("conflict"); expect(hook.result.current.writable).toBe(false); expect(hook.result.current.levels).toEqual([]);
  });
});
