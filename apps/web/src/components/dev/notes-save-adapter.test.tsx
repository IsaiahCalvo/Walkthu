// @vitest-environment jsdom

import { StrictMode, type PropsWithChildren } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerModeProvider, type ViewerMode } from "../viewer/viewer-mode";
import { draftKey, readDraft, writeDraft } from "../viewer/pin-layer/pin-draft-persistence";
import { useNoteAutosave, type NoteSaveResult } from "../viewer/pin-layer/use-note-autosave";
import {
  NotesSaveAdapterProvider,
  useDevelopmentNotesSaveAdapter,
  type DevelopmentNotesSaveAdapter,
} from "./notes-save-adapter";

// The transport treats the native envelope as opaque. Decoded Yjs validation is
// covered by server guard tests and the real browser-captured fixture checks.
const content = JSON.stringify({
  type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: "0.22.4",
  update: "AQID", summary: { text: "Fixture café\nSecond line ✏️", blockCount: 3, shapeCount: 1 },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

let sequence = 0;
const isolatedKey = () => draftKey.drawer(`notes-save-adapter-test-${++sequence}`);

function withAdapter(save: DevelopmentNotesSaveAdapter, mode: ViewerMode = "edit") {
  return function Wrapper({ children }: PropsWithChildren) {
    return <StrictMode><ViewerModeProvider value={{ mode }}>
      <NotesSaveAdapterProvider save={save}>{children}</NotesSaveAdapterProvider>
    </ViewerModeProvider></StrictMode>;
  };
}

async function advance() {
  await act(async () => { vi.advanceTimersByTime(750); });
}

describe("development Notes save transport", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });

  afterEach(async () => {
    await act(async () => { cleanup(); });
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("retains the default save path when no provider is mounted", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    const key = isolatedKey();
    const { result } = renderHook(() => ({
      adapter: useDevelopmentNotesSaveAdapter(),
      autosave: useNoteAutosave({ key, save }),
    }));
    expect(result.current.adapter).toBeNull();
    act(() => { result.current.autosave.schedule(content); });
    await advance();
    expect(save).toHaveBeenCalledExactlyOnceWith(content);
    expect(result.current.autosave.status).toBe("saved");
  });

  it("sends the exact workspace fixture key and bytes to the adapter and waits for its acknowledgement", async () => {
    const key = draftKey.drawer("notes-workspace-fixture-a");
    const completion = deferred<NoteSaveResult>();
    const adapter = vi.fn(() => completion.promise);
    const save = vi.fn().mockResolvedValue({ ok: true });
    const onSaved = vi.fn();
    const { result } = renderHook(() => useNoteAutosave({ key, save, onSaved }), {
      wrapper: withAdapter(adapter),
    });

    act(() => { result.current.schedule(content); });
    expect(readDraft(key)).toBe(content);
    expect(result.current.status).toBe("pending");
    await advance();
    expect(adapter).toHaveBeenCalledExactlyOnceWith("walkthrough:notes-workspace-fixture-a:notes", content);
    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe("saving");
    expect(readDraft(key)).toBe(content);
    expect(onSaved).not.toHaveBeenCalled();

    await act(async () => { completion.resolve({ ok: true }); });
    expect(result.current.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(content);
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps a failed adapter draft and retries through the adapter without falling back to the real save", async () => {
    const key = isolatedKey();
    const adapter = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "Local fixture unavailable" })
      .mockResolvedValueOnce({ ok: true });
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useNoteAutosave({ key, save }), { wrapper: withAdapter(adapter) });

    act(() => { result.current.schedule(content); });
    await advance();
    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Local fixture unavailable");
    expect(readDraft(key)).toBe(content);
    expect(save).not.toHaveBeenCalled();
    await act(async () => { await result.current.retry(); });
    expect(adapter).toHaveBeenNthCalledWith(2, key, content);
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("flushes the old scope to its original adapter key when the mounted document changes", async () => {
    const firstKey = isolatedKey();
    const nextKey = draftKey.node("notes-workspace-fixture-b", "notes-workspace-fixture-b-pin-2", "notes");
    const adapter = vi.fn().mockResolvedValue({ ok: true });
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { result, rerender } = renderHook(({ key }) => useNoteAutosave({ key, save }), {
      initialProps: { key: firstKey }, wrapper: withAdapter(adapter),
    });

    act(() => { result.current.schedule(content); });
    await act(async () => { rerender({ key: nextKey }); });
    expect(adapter).toHaveBeenCalledExactlyOnceWith(firstKey, content);
    act(() => { result.current.schedule(`${content}\n`); });
    await advance();
    expect(adapter).toHaveBeenNthCalledWith(2, nextKey, `${content}\n`);
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(save).not.toHaveBeenCalled();
    expect(readDraft(firstKey)).toBeNull();
    expect(readDraft(nextKey)).toBeNull();
  });

  it("does not adopt an owner's draft or invoke either save path in view-only mode", async () => {
    const key = isolatedKey();
    writeDraft(key, content);
    const adapter = vi.fn().mockResolvedValue({ ok: true });
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useNoteAutosave({ key, save }), { wrapper: withAdapter(adapter, "readonly") });

    expect(result.current.content).toBeUndefined();
    act(() => { result.current.schedule("attempted readonly edit"); });
    await act(async () => { await result.current.flush(); await result.current.retry(); });
    await advance();
    expect(adapter).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(readDraft(key)).toBe(content);
  });

  it("disables the provider and hook in production and uses the existing save callback", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const key = isolatedKey();
    const adapter = vi.fn().mockResolvedValue({ ok: true });
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => ({
      adapter: useDevelopmentNotesSaveAdapter(),
      autosave: useNoteAutosave({ key, save }),
    }), { wrapper: withAdapter(adapter) });

    expect(result.current.adapter).toBeNull();
    act(() => { result.current.autosave.schedule(content); });
    await advance();
    expect(adapter).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledExactlyOnceWith(content);
    expect(result.current.autosave.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
  });
});
