// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { MediaRecord } from "@/lib/walkthrough-read-model/types";
import { NotesMediaProvider, useNotesMedia } from "./notes-media-context";

const actions = vi.hoisted(() => ({ create: vi.fn(), finalize: vi.fn(), read: vi.fn(), remove: vi.fn() }));
vi.mock("@/app/actions/notes-media-actions", () => ({
  createNotesMediaUploadAction: actions.create, finalizeNotesMediaUploadAction: actions.finalize, getNotesMediaReadUrlAction: actions.read,
}));
vi.mock("@/app/actions/media-actions", () => ({ deleteMediaAction: actions.remove }));

const walkthroughId = "11111111-1111-4111-8111-111111111111";
const nodeId = "22222222-2222-4222-8222-222222222222";
const mediaId = "33333333-3333-4333-8333-333333333333";
const sourceId = `walkthru-media:${mediaId}`;
const record = (node: string | null = null, url = "https://storage.test/audio"): MediaRecord => ({
  id: mediaId, node_id: node, kind: "audio", captured_at_ms: 0, storage_path: "authorized/audio.wav", signedUrl: url,
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Notes media authority", () => {
  it("loads readonly global audio from its authorized read model without authenticated actions", async () => {
    const blob = new Blob(["sound"], { type: "audio/wav" });
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers(), blob: async () => blob });
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useNotesMedia({ scope: { walkthroughId, nodeId: null }, readOnly: true }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId={walkthroughId} records={[record()]}>{children}</NotesMediaProvider>,
    });
    expect(result.current.uploadMedia).toBeUndefined();
    expect(await result.current.loadMedia?.(sourceId, new AbortController().signal)).toBe(blob);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://storage.test/audio", expect.any(Object));
    expect(actions.read).not.toHaveBeenCalled();
    expect(actions.create).not.toHaveBeenCalled();
  });

  it("withholds readonly media from another node or a malformed reference", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useNotesMedia({ scope: { walkthroughId, nodeId }, readOnly: true }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId={walkthroughId} records={[record()]}>{children}</NotesMediaProvider>,
    });
    expect(await result.current.loadMedia?.(sourceId, new AbortController().signal)).toBeNull();
    expect(await result.current.loadMedia?.("data:audio/wav,unsafe", new AbortController().signal)).toBeNull();
    expect(fetch).not.toHaveBeenCalled(); expect(actions.read).not.toHaveBeenCalled();
  });

  it("retains loader identity across record refreshes and reads the latest authorized URL", async () => {
    let records = [record()];
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers(), blob: async () => new Blob(["sound"], { type: "audio/wav" }) });
    vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useNotesMedia({ scope: { walkthroughId }, readOnly: true }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId={walkthroughId} records={records}>{children}</NotesMediaProvider>,
    });
    const load = result.current.loadMedia;
    records = [record(null, "https://storage.test/refreshed")]; rerender();
    expect(result.current.loadMedia).toBe(load);
    await load?.(sourceId, new AbortController().signal);
    expect(fetch).toHaveBeenLastCalledWith("https://storage.test/refreshed", expect.any(Object));
  });

  it("changes loader identity when note scope or readonly authority changes", () => {
    const initialProps: { node: string | null; readOnly: boolean } = { node: null, readOnly: true };
    const { result, rerender } = renderHook(({ node, readOnly }: { node: string | null; readOnly: boolean }) => useNotesMedia({ scope: { walkthroughId, nodeId: node }, readOnly }), {
      initialProps,
      wrapper: ({ children }: { children: ReactNode }) => <NotesMediaProvider walkthroughId={walkthroughId} records={[]}>{children}</NotesMediaProvider>,
    });
    const global = result.current.loadMedia;
    rerender({ node: nodeId, readOnly: true });
    const pin = result.current.loadMedia;
    expect(pin).not.toBe(global);
    rerender({ node: nodeId, readOnly: false });
    expect(result.current.loadMedia).not.toBe(pin);
    expect(result.current.uploadMedia).toBeTypeOf("function");
  });

  it("does not infer scope and requires the provider's walkthrough even for fixture transport", () => {
    const transport = { loadMedia: vi.fn(), uploadMedia: vi.fn() };
    const { result } = renderHook(() => useNotesMedia({ scope: { walkthroughId: "99999999-9999-4999-8999-999999999999" }, readOnly: false }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId={walkthroughId} records={[]} transport={transport}>{children}</NotesMediaProvider>,
    });
    expect(result.current.loadMedia).toBeUndefined(); expect(result.current.uploadMedia).toBeUndefined();
    expect(transport.loadMedia).not.toHaveBeenCalled();
    const missing = renderHook(() => useNotesMedia({ readOnly: false }));
    expect(missing.result.current.loadMedia).toBeUndefined(); expect(missing.result.current.uploadMedia).toBeUndefined();
  });

  it("keeps synthetic fixture scopes disabled without an explicit transport", () => {
    const { result } = renderHook(() => useNotesMedia({ scope: { walkthroughId: "notes-fixture" }, readOnly: false }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId="notes-fixture" records={[]}>{children}</NotesMediaProvider>,
    });
    expect(result.current.loadMedia).toBeUndefined(); expect(result.current.uploadMedia).toBeUndefined();
  });

  it("inherits an injected fixture transport only through the exact same provider walkthrough", async () => {
    const blob = new Blob(["sound"], { type: "audio/wav" });
    const transport = { loadMedia: vi.fn().mockResolvedValue(blob), uploadMedia: vi.fn() };
    const { result } = renderHook(() => useNotesMedia({ scope: { walkthroughId: "notes-fixture", nodeId: "pin-fixture" }, readOnly: true }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId="notes-fixture" records={[]} transport={transport}>
        <NotesMediaProvider walkthroughId="notes-fixture" records={[]}>{children}</NotesMediaProvider>
      </NotesMediaProvider>,
    });
    const signal = new AbortController().signal;
    expect(await result.current.loadMedia?.(sourceId, signal)).toBe(blob);
    expect(transport.loadMedia).toHaveBeenCalledExactlyOnceWith({ walkthroughId: "notes-fixture", nodeId: "pin-fixture" }, sourceId, signal, true);
    expect(result.current.uploadMedia).toBeUndefined();
    const mismatch = renderHook(() => useNotesMedia({ scope: { walkthroughId: "other-fixture" }, readOnly: false }), {
      wrapper: ({ children }) => <NotesMediaProvider walkthroughId="notes-fixture" records={[]} transport={transport}>
        <NotesMediaProvider walkthroughId="other-fixture" records={[]}>{children}</NotesMediaProvider>
      </NotesMediaProvider>,
    });
    expect(mismatch.result.current.loadMedia).toBeUndefined(); expect(mismatch.result.current.uploadMedia).toBeUndefined();
  });
});
