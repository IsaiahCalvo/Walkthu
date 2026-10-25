// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerPageOrder } from "./use-viewer-page-order";
import {
  onPageHistory,
  replayPageHistory,
  registerPageAnnotationGate,
} from "./page-history-bridge";
import type { SavePageOrderResult } from "@/app/actions/page-order-actions";

const save = vi.hoisted(() => vi.fn());
const {copy,refresh}=vi.hoisted(()=>({copy:vi.fn(),refresh:vi.fn()}));
vi.mock("@/app/actions/page-copy-actions",()=>({copyPageOrderAction:copy}));
vi.mock("./refresh-copied-page-content",()=>({refreshCopiedPageContent:refresh}));
vi.mock("@/app/actions/page-order-actions", () => ({
  savePageOrderAction: save,
}));
const page = (pageIndex: number) => ({
  floorId: "floor",
  assetId: "asset",
  pageIndex,
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("viewer page order persistence", () => {
  it("records copy selection and restores both views through Undo and Redo", async () => {
    const before = {activePageKey:"floor:0",transform:{tx:210,ty:24,scale:.75},zoomMode:"custom" as const,selectedPageKeys:["floor:0"],pageOffset:{left:120,top:0}};
    const after = {...before,activePageKey:"floor:1000001",selectedPageKeys:["floor:1000001"],transform:{tx:210,ty:-588,scale:.75},pageOffset:{left:120,top:816}};
    const begin=vi.fn(),restore=vi.fn().mockResolvedValue(after),end=vi.fn();
    const view={current:{capture:()=>before,begin,restore,end}};
    const record=vi.fn(),off=onPageHistory(record);
    const original=[page(0),page(1)],copied=[page(0),{...page(1000001),sourcePageIndex:0},page(1)];
    copy.mockResolvedValue({ok:true,order:copied,revision:1});refresh.mockResolvedValue(true);
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"views",initialOrder:original,canEdit:true,view}));
    await act(async()=>{expect(await result.current.saveOrder(copied,true,[{floorId:"floor",sourcePageIndex:0,pageIndex:1000001}],undefined,["floor:1000001"])).toBe(true);});
    expect(begin).toHaveBeenCalledOnce();
    expect(restore).toHaveBeenCalledWith(before,copied,["floor:1000001"]);
    expect(record).toHaveBeenCalledWith({walkthroughId:"views",before:original,after:copied,beforeView:before,afterView:after});
    save.mockResolvedValueOnce({ok:true,order:original,revision:2});restore.mockResolvedValueOnce(before);
    await act(async()=>{expect(await replayPageHistory("views",original,copied,before)).toBe(true);});
    expect(restore).toHaveBeenLastCalledWith(before,original,undefined);
    save.mockResolvedValueOnce({ok:true,order:copied,revision:3});restore.mockResolvedValueOnce(after);
    await act(async()=>{expect(await replayPageHistory("views",copied,original,after)).toBe(true);});
    expect(restore).toHaveBeenLastCalledWith(after,copied,undefined);
    expect(record).toHaveBeenCalledOnce();expect(end).toHaveBeenCalledTimes(3);off();
  });
  it("restores the prior camera and selection after a failed optimistic page save",async()=>{
    const before={activePageKey:"floor:0",transform:{tx:110,ty:24,scale:.8},zoomMode:"fit-page" as const,selectedPageKeys:["floor:0"]};
    const view={current:{capture:()=>before,begin:vi.fn(),restore:vi.fn().mockResolvedValue(before),end:vi.fn()}};
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"rollback-view",initialOrder:[page(0),page(1)],canEdit:true,view}));
    save.mockRejectedValueOnce(new Error("offline"));
    await act(async()=>{expect(await result.current.saveOrder([page(1),page(0)])).toBe(false);});
    expect(view.current.restore).toHaveBeenCalledWith(before,[page(0),page(1)],undefined);
    expect(view.current.end).toHaveBeenCalledOnce();
  });

  it("keeps the shared gate pending until the camera settles",async()=>{
    const snapshot={activePageKey:"floor:0",transform:{tx:110,ty:24,scale:.8},zoomMode:"custom" as const,selectedPageKeys:["floor:0"]};
    let finish!:(value:typeof snapshot)=>void;
    const view={current:{capture:()=>snapshot,begin:vi.fn(),restore:vi.fn(()=>new Promise<typeof snapshot>(resolve=>{finish=resolve;})),end:vi.fn()}};
    save.mockResolvedValue({ok:true,order:[page(1),page(0)],revision:1});
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"pending-view",initialOrder:[page(0),page(1)],canEdit:true,view}));
    let pending!:Promise<boolean>;act(()=>{pending=result.current.saveOrder([page(1),page(0)]);});
    await waitFor(()=>expect(view.current.restore).toHaveBeenCalled());
    expect(result.current.pending).toBe(true);expect(await replayPageHistory("pending-view",[page(0),page(1)])).toBe(false);
    await act(async()=>{finish(snapshot);await pending;});expect(result.current.pending).toBe(false);
  });
  it("keeps an acknowledged page order if only the camera restore fails",async()=>{
    const snapshot={activePageKey:"floor:0",transform:{tx:110,ty:24,scale:.8},zoomMode:"custom" as const,selectedPageKeys:["floor:0"]};
    const view={current:{capture:()=>snapshot,begin:vi.fn(),restore:vi.fn().mockRejectedValue(new Error("unmounted view")),end:vi.fn()}};
    const changed=[page(1),page(0)];save.mockResolvedValue({ok:true,order:changed,revision:1});
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"view-error",initialOrder:[page(0),page(1)],canEdit:true,view}));
    await act(async()=>{expect(await result.current.saveOrder(changed)).toBe(true);});
    expect(result.current.order).toEqual(changed);expect(result.current.revision).toBe(1);expect(result.current.error).toContain("view could not be restored");expect(result.current.error).toContain("Pages saved");
  });
  it.each(["rejected", "thrown", "notes"] as const)("keeps the real %s save error when rollback view also fails",async(failure)=>{
    const snapshot={activePageKey:"floor:0",transform:{tx:110,ty:24,scale:.8},zoomMode:"custom" as const,selectedPageKeys:["floor:0"]};
    const view={current:{capture:()=>snapshot,begin:vi.fn(),restore:vi.fn().mockRejectedValue(new Error("unmounted view")),end:vi.fn()}};
    const before=[page(0),page(1)],after=[page(1),page(0)];
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"failed-view-"+failure,initialOrder:before,canEdit:true,view}));
    if(failure==="rejected")save.mockResolvedValue({ok:false,reason:"Permission changed. Reload and try again."});
    else if(failure==="thrown")save.mockRejectedValue(new Error("offline"));
    await act(async()=>{expect(await result.current.saveOrder(after,true,failure==="notes"?[{floorId:"floor",sourcePageIndex:0,pageIndex:1000001}]:[],failure==="notes"?async()=>false:undefined)).toBe(false);});
    expect(result.current.order).toEqual(before);expect(result.current.revision).toBe(0);expect(result.current.pending).toBe(false);
    expect(result.current.error).toContain(failure==="rejected"?"Permission changed":failure==="thrown"?"Could not save page order":"latest notes could not save");
    expect(result.current.error).toContain("view could not be restored");expect(result.current.error).not.toContain("Page order updated");
    if(failure==="notes")expect(copy).not.toHaveBeenCalled();
  });

  it("waits for the latest notes and refreshed copy content before releasing the shared gate",async()=>{
    const record=vi.fn(),unregister=onPageHistory(record);let saveNotes!:(ok:boolean)=>void,loadContent!:(ok:boolean)=>void;
    const copied=[page(0),{...page(1000001),sourcePageIndex:0}],copies=[{floorId:"floor",sourcePageIndex:0,pageIndex:1000001}];
    copy.mockResolvedValue({ok:true,order:copied,revision:1});refresh.mockImplementation(()=>new Promise(resolve=>{loadContent=resolve;}));
    const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"copy",initialOrder:[page(0)],canEdit:true}));
    let pending!:Promise<boolean>;act(()=>{pending=result.current.saveOrder(copied,true,copies,()=>new Promise(resolve=>{saveNotes=resolve;}));});expect(result.current.pending).toBe(true);expect(copy).not.toHaveBeenCalled();expect(await result.current.saveOrder([])).toBe(false);
    await act(async()=>{saveNotes(true);await Promise.resolve();await Promise.resolve();});expect(copy).toHaveBeenCalledTimes(1);expect(result.current.pending).toBe(true);expect(record).not.toHaveBeenCalled();
    await act(async()=>{loadContent(true);await pending;});expect(result.current.pending).toBe(false);expect(record).toHaveBeenCalledTimes(1);unregister();
  });
  it("refuses to undo over page changes loaded from another session",async()=>{
    const before=[page(0),page(1)],after=[page(1),page(0)];const {result}=renderHook(()=>useViewerPageOrder({walkthroughId:"remote",initialOrder:before,canEdit:true}));
    await act(async()=>{expect(await replayPageHistory("remote",before,after)).toBe(false);});expect(save).not.toHaveBeenCalled();expect(result.current.error).toContain("another session");
  });
  it("optimistically reorders, serializes saves and uses the acknowledged revision", async () => {
    let resolve!: (result: SavePageOrderResult) => void;
    save.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { result, rerender } = renderHook(
      ({ initialOrder }) =>
        useViewerPageOrder({
          walkthroughId: "one",
          initialOrder,
          initialRevision: 0,
          canEdit: true,
        }),
      { initialProps: { initialOrder: [page(0), page(1)] } },
    );
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.pending).toBe(true);
    expect(result.current.order).toEqual([page(1), page(0)]);
    expect(await result.current.saveOrder([page(0), page(1)])).toBe(false);
    // Secondary payload hydration can supply a fresh array during the save.
    rerender({ initialOrder: [page(0), page(1)] });
    await act(async () => {
      resolve({ ok: true, revision: 1, order: [page(1), page(0)] });
      await pending;
    });
    expect(result.current.pending).toBe(false);
    save.mockResolvedValueOnce({
      ok: true,
      revision: 2,
      order: [page(0), page(1)],
    });
    await act(async () => {
      await result.current.saveOrder([page(0), page(1)]);
    });
    expect(save).toHaveBeenLastCalledWith({
      walkthroughId: "one",
      expectedRevision: 1,
      order: [page(0), page(1)],
    });
  });

  it("records acknowledged changes once and replays them with current revisions without creating new history", async () => {
    const record = vi.fn(),
      unsubscribe = onPageHistory(record);
    try {
      const { result } = renderHook(() =>
        useViewerPageOrder({
          walkthroughId: "history",
          initialOrder: [page(0), page(1)],
          initialRevision: 2,
          canEdit: true,
        }),
      );
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(1), page(0)],
        revision: 3,
      });
      await act(async () => {
        await result.current.saveOrder([page(1), page(0)]);
      });
      expect(record).toHaveBeenCalledExactlyOnceWith({
        walkthroughId: "history",
        before: [page(0), page(1)],
        after: [page(1), page(0)],
      });
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(0), page(1)],
        revision: 4,
      });
      await act(async () => {
        expect(await replayPageHistory("history", [page(0), page(1)])).toBe(
          true,
        );
      });
      expect(save).toHaveBeenLastCalledWith({
        walkthroughId: "history",
        expectedRevision: 3,
        order: [page(0), page(1)],
      });
      expect(record).toHaveBeenCalledTimes(1);
      expect(result.current.order).toEqual([page(0), page(1)]);
    } finally {
      unsubscribe();
    }
  });

  it("waits for annotation writes so page changes cannot lose their shared undo entry", async () => {
    let locked = true;
    const gate = {
      isBusy: () => locked,
      tryAcquire: () => {
        if (locked) return false;
        locked = true;
        return true;
      },
      release: () => {
        locked = false;
      },
    };
    const unregister = registerPageAnnotationGate("gated", gate),
      record = vi.fn(),
      unsubscribe = onPageHistory(() => record(locked));
    try {
      const { result } = renderHook(() =>
        useViewerPageOrder({
          walkthroughId: "gated",
          initialOrder: [page(0), page(1)],
          canEdit: true,
        }),
      );
      await act(async () => {
        expect(await result.current.saveOrder([page(1), page(0)])).toBe(false);
      });
      expect(save).not.toHaveBeenCalled();
      gate.release();
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(1), page(0)],
        revision: 1,
      });
      await act(async () => {
        expect(await result.current.saveOrder([page(1), page(0)])).toBe(true);
      });
      expect(record).toHaveBeenCalledExactlyOnceWith(false);
    } finally {
      unregister();
      unsubscribe();
    }
  });

  it("rolls back a failed save and adopts a conflicting session's confirmed order", async () => {
    const { result } = renderHook(() =>
      useViewerPageOrder({
        walkthroughId: "one",
        initialOrder: [page(0), page(1)],
        canEdit: true,
      }),
    );
    save.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.order).toEqual([page(0), page(1)]);
    expect(result.current.error).toContain("restored");
    save.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      revision: 4,
      order: [page(2), page(0), page(1)],
      reason: "Changed elsewhere",
    });
    await act(async () => {
      await result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.order).toEqual([page(2), page(0), page(1)]);
    expect(result.current.error).toBe("Changed elsewhere");
  });

  it("ignores a response from a previous walkthrough and never writes in readonly mode", async () => {
    let resolve!: (result: SavePageOrderResult) => void;
    save.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { result, rerender } = renderHook(
      ({ id, canEdit }) =>
        useViewerPageOrder({
          walkthroughId: id,
          initialOrder: [page(0), page(1)],
          canEdit,
        }),
      { initialProps: { id: "one", canEdit: true } },
    );
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.saveOrder([page(1), page(0)]);
    });
    rerender({ id: "two", canEdit: false });
    await waitFor(() => expect(result.current.pending).toBe(false));
    await act(async () => {
      resolve({ ok: true, revision: 1, order: [page(1), page(0)] });
      await pending;
    });
    expect(result.current.order).toEqual([page(0), page(1)]);
    expect(await result.current.saveOrder([page(1), page(0)])).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
