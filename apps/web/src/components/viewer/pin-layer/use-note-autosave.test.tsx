// @vitest-environment jsdom

import { StrictMode, useEffect, type PropsWithChildren } from "react";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerModeProvider } from "../viewer-mode";
import { readDraft } from "./pin-draft-persistence";
import { useNoteAutosave, type NoteSaveResult } from "./use-note-autosave";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((complete, fail) => { resolve = complete; reject = fail; });
  return { promise, resolve, reject };
}

let nextKey = 0;
const documentKey = () => `autosave-test:${++nextKey}`;

async function advance(ms = 750) {
  await act(async () => { vi.advanceTimersByTime(ms); });
}

describe("useNoteAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });

  afterEach(async () => {
    await act(async () => { cleanup(); });
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("backs up immediately, debounces the latest edit, and only reports Saved after acknowledgement", async () => {
    const key = documentKey();
    const completion = deferred<NoteSaveResult>();
    const save = vi.fn(() => completion.promise);
    const onSaved = vi.fn();
    const { result } = renderHook(() => useNoteAutosave({ key, save, onSaved }));

    act(() => { result.current.schedule("first"); });
    await advance(500);
    act(() => { result.current.schedule("latest"); });
    expect(readDraft(key)).toBe("latest");
    expect(result.current.status).toBe("pending");
    await advance(749);
    expect(save).not.toHaveBeenCalled();
    await advance(1);
    expect(save).toHaveBeenCalledExactlyOnceWith("latest");
    expect(result.current.status).toBe("saving");
    expect(readDraft(key)).toBe("latest");
    expect(onSaved).not.toHaveBeenCalled();

    await act(async () => { completion.resolve({ ok: true }); });
    expect(result.current.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
    expect(onSaved).toHaveBeenCalledExactlyOnceWith("latest");
  });

  it("retains failed drafts and reports the action's error until an explicit retry succeeds", async () => {
    const key = documentKey();
    const save = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "Session expired. Sign in again." })
      .mockResolvedValueOnce({ ok: true });
    const onSaved = vi.fn();
    const { result } = renderHook(() => useNoteAutosave({ key, save, onSaved }));

    act(() => { result.current.schedule("keep me"); });
    await advance();
    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Session expired. Sign in again.");
    expect(readDraft(key)).toBe("keep me");
    expect(onSaved).not.toHaveBeenCalled();
    await advance(60_000);
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
      await result.current.flush();
    });
    expect(save).toHaveBeenCalledOnce();

    await act(async () => { await result.current.retry(); });
    expect(save).toHaveBeenNthCalledWith(2, "keep me");
    expect(result.current.status).toBe("saved");
    expect(result.current.error).toBeNull();
    expect(readDraft(key)).toBeNull();
  });

  it("retains the recovery copy when a malformed action result has a truthy non-boolean acknowledgement", async () => {
    const key = documentKey();
    const save = vi.fn().mockResolvedValue({ ok: "saved" });
    const onSaved = vi.fn();
    const { result } = renderHook(() => useNoteAutosave({ key, save, onSaved }));

    act(() => { result.current.schedule("preserve these bytes"); });
    await advance();

    expect(result.current.status).toBe("error");
    expect(readDraft(key)).toBe("preserve these bytes");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("observes thrown saves and keeps the shared queue usable for a new edit", async () => {
    const key = documentKey();
    const save = vi.fn()
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useNoteAutosave({ key, save }));

    act(() => { result.current.schedule("offline bytes"); });
    await advance();
    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Network unavailable");
    expect(readDraft(key)).toBe("offline bytes");

    act(() => { result.current.schedule("new bytes"); });
    await advance();
    expect(save).toHaveBeenNthCalledWith(2, "new bytes");
    expect(result.current.status).toBe("saved");
  });

  it("flushes pending edits on unmount and retains their backup while the request is outstanding", async () => {
    const key = documentKey();
    const completion = deferred<NoteSaveResult>();
    const save = vi.fn(() => completion.promise);
    const { result, unmount } = renderHook(() => useNoteAutosave({ key, save }));
    act(() => { result.current.schedule("closing draft"); });

    await act(async () => { unmount(); });
    expect(save).toHaveBeenCalledExactlyOnceWith("closing draft");
    expect(readDraft(key)).toBe("closing draft");
    await act(async () => { completion.resolve({ ok: true }); });
    expect(readDraft(key)).toBeNull();
    await advance();
    expect(save).toHaveBeenCalledOnce();
  });

  it.each(["pagehide", "visibilitychange"])("flushes on %s without duplicating an in-flight request", async (eventName) => {
    const key = documentKey();
    const completion = deferred<NoteSaveResult>();
    const save = vi.fn(() => completion.promise);
    const { result } = renderHook(() => useNoteAutosave({ key, save }));
    act(() => { result.current.schedule("page exit draft"); });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

    await act(async () => {
      const target = eventName === "pagehide" ? window : document;
      target.dispatchEvent(new Event(eventName));
      target.dispatchEvent(new Event(eventName));
    });
    expect(save).toHaveBeenCalledExactlyOnceWith("page exit draft");
    expect(readDraft(key)).toBe("page exit draft");
    await act(async () => { completion.resolve({ ok: true }); });
    expect(result.current.status).toBe("saved");
  });

  it("restores a recovery draft as pending and submits it without requiring another edit", async () => {
    const key = documentKey();
    window.localStorage.setItem(key, "recovered bytes");
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useNoteAutosave({ key, save }));

    expect(result.current.status).toBe("pending");
    await advance();
    expect(save).toHaveBeenCalledExactlyOnceWith("recovered bytes");
    expect(readDraft(key)).toBeNull();
    expect(result.current.status).toBe("saved");
  });

  it("shares debounce and status so an older mounted surface cannot save after a newer edit", async () => {
    const key = documentKey();
    const firstSave = vi.fn().mockResolvedValue({ ok: true });
    const latestSave = vi.fn().mockResolvedValue({ ok: true });
    const older = renderHook(() => useNoteAutosave({ key, save: firstSave }));
    const newer = renderHook(() => useNoteAutosave({ key, save: latestSave }));
    act(() => { older.result.current.schedule("old surface"); });
    await advance(400);
    act(() => { newer.result.current.schedule("new surface"); });
    expect(older.result.current.status).toBe("pending");
    expect(older.result.current.content).toBe("new surface");
    await advance(350);
    expect(firstSave).not.toHaveBeenCalled();
    expect(latestSave).not.toHaveBeenCalled();

    await act(async () => { older.unmount(); });
    expect(firstSave).not.toHaveBeenCalled();
    expect(latestSave).toHaveBeenCalledExactlyOnceWith("new surface");
    expect(newer.result.current.status).toBe("saved");
    expect(newer.result.current.content).toBe("new surface");
    await advance(750);
    expect(latestSave).toHaveBeenCalledOnce();
  });

  it("serializes cross-surface requests and prevents stale acknowledgements clearing newer drafts", async () => {
    const key = documentKey();
    const firstCompletion = deferred<NoteSaveResult>();
    const latestCompletion = deferred<NoteSaveResult>();
    const saveFirst = vi.fn(() => firstCompletion.promise);
    const saveLatest = vi.fn(() => latestCompletion.promise);
    const firstSaved = vi.fn();
    const latestSaved = vi.fn();
    const first = renderHook(() => useNoteAutosave({ key, save: saveFirst, onSaved: firstSaved }));
    const latest = renderHook(() => useNoteAutosave({ key, save: saveLatest, onSaved: latestSaved }));
    act(() => { first.result.current.schedule("first bytes"); });
    await advance();
    act(() => { latest.result.current.schedule("latest bytes"); });
    await advance();
    expect(saveFirst).toHaveBeenCalledOnce();
    expect(saveLatest).not.toHaveBeenCalled();

    await act(async () => { firstCompletion.resolve({ ok: true }); });
    expect(saveLatest).toHaveBeenCalledExactlyOnceWith("latest bytes");
    expect(readDraft(key)).toBe("latest bytes");
    expect(first.result.current.status).toBe("saving");
    expect(latest.result.current.status).toBe("saving");
    expect(firstSaved).not.toHaveBeenCalled();

    await act(async () => { latestCompletion.resolve({ ok: true }); });
    expect(readDraft(key)).toBeNull();
    expect(first.result.current.status).toBe("saved");
    expect(latest.result.current.status).toBe("saved");
    expect(first.result.current.content).toBe("latest bytes");
    expect(latest.result.current.content).toBe("latest bytes");
    expect(latestSaved).toHaveBeenCalledExactlyOnceWith("latest bytes");
  });

  it("flushes the previous document with its own callback when the document key changes", async () => {
    const firstKey = documentKey();
    const nextKey = documentKey();
    const saveFirst = vi.fn().mockResolvedValue({ ok: true });
    const saveNext = vi.fn().mockResolvedValue({ ok: true });
    const { result, rerender } = renderHook(({ key, save }) => useNoteAutosave({ key, save }), {
      initialProps: { key: firstKey, save: saveFirst },
    });
    act(() => { result.current.schedule("first document"); });
    await act(async () => { rerender({ key: nextKey, save: saveNext }); });
    expect(saveFirst).toHaveBeenCalledExactlyOnceWith("first document");
    expect(saveNext).not.toHaveBeenCalled();
    act(() => { result.current.schedule("next document"); });
    await advance();
    expect(saveNext).toHaveBeenCalledExactlyOnceWith("next document");
    expect(readDraft(firstKey)).toBeNull();
    expect(readDraft(nextKey)).toBeNull();
  });

  it("routes final native bytes emitted during old-editor disposal to the old document after the next key commits", async () => {
    const firstKey = documentKey();
    const nextKey = documentKey();
    const completion = deferred<NoteSaveResult>();
    const saveFirst = vi.fn(() => completion.promise);
    const saveNext = vi.fn().mockResolvedValue({ ok: true });

    function FinalNativeBytes({ schedule, flush }: { schedule: (content: string) => void; flush: () => Promise<void> }) {
      useEffect(() => () => {
        schedule("final native bytes from first document");
        void flush();
      }, [schedule, flush]);
      return null;
    }
    function Harness({ document, save }: { document: string; save: (content: string) => Promise<NoteSaveResult> }) {
      const autosave = useNoteAutosave({ key: document, save });
      return document === firstKey ? <FinalNativeBytes schedule={autosave.schedule} flush={autosave.flush} /> : null;
    }

    const { rerender } = render(<Harness document={firstKey} save={saveFirst} />);
    await act(async () => { rerender(<Harness document={nextKey} save={saveNext} />); });
    expect(saveFirst).toHaveBeenCalledExactlyOnceWith("final native bytes from first document");
    expect(saveNext).not.toHaveBeenCalled();
    expect(readDraft(firstKey)).toBe("final native bytes from first document");
    expect(readDraft(nextKey)).toBeNull();
    await act(async () => { completion.resolve({ ok: true }); });
    expect(readDraft(firstKey)).toBeNull();
  });

  it("keeps scheduling callbacks stable while using the current save callback for future edits", async () => {
    const key = documentKey();
    const firstSave = vi.fn().mockResolvedValue({ ok: true });
    const latestSave = vi.fn().mockResolvedValue({ ok: true });
    const { result, rerender } = renderHook(({ save }) => useNoteAutosave({ key, save }), {
      initialProps: { save: firstSave },
    });
    const schedule = result.current.schedule;
    rerender({ save: latestSave });
    expect(result.current.schedule).toBe(schedule);
    act(() => { schedule("future edit"); });
    await advance();
    expect(firstSave).not.toHaveBeenCalled();
    expect(latestSave).toHaveBeenCalledExactlyOnceWith("future edit");
  });

  it("does not call a newer storage draft Saved when an older request completes", async () => {
    const key = documentKey();
    const completion = deferred<NoteSaveResult>();
    const save = vi.fn()
      .mockImplementationOnce(() => completion.promise)
      .mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useNoteAutosave({ key, save }));
    act(() => { result.current.schedule("submitted bytes"); });
    await advance();
    window.localStorage.setItem(key, "newer recovery bytes");
    await act(async () => { completion.resolve({ ok: true }); });
    expect(readDraft(key)).toBe("newer recovery bytes");
    expect(result.current.status).toBe("pending");
    await advance();
    expect(save).toHaveBeenNthCalledWith(2, "newer recovery bytes");
    expect(result.current.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
  });

  it("keeps current bytes for retry when recovery storage fails and avoids restoring obsolete bytes after success", async () => {
    const key = documentKey();
    window.localStorage.setItem(key, "old recovery bytes");
    const save = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "Network unavailable." })
      .mockResolvedValueOnce({ ok: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { result } = renderHook(() => useNoteAutosave({ key, save }));
    const storage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    act(() => { result.current.schedule("current bytes"); });
    expect(result.current.error).toContain("Local backup is unavailable");
    await advance();
    expect(result.current.status).toBe("error");
    expect(result.current.error).toContain("Network unavailable.");
    expect(result.current.error).toContain("Local backup is unavailable");
    expect(readDraft(key)).toBe("old recovery bytes");
    await act(async () => { await result.current.retry(); });
    expect(save).toHaveBeenNthCalledWith(2, "current bytes");
    expect(result.current.status).toBe("saved");
    expect(readDraft(key)).toBeNull();
    await advance();
    expect(save).toHaveBeenCalledTimes(2);
    storage.mockRestore();
    warn.mockRestore();
  });

  it("does not restore, overwrite, or submit a private draft in a public readonly viewer", async () => {
    const key = documentKey();
    window.localStorage.setItem(key, "private draft");
    const save = vi.fn().mockResolvedValue({ ok: true });
    const wrapper = ({ children }: PropsWithChildren) => (
      <ViewerModeProvider value={{ mode: "readonly" }}>{children}</ViewerModeProvider>
    );
    const { result, unmount } = renderHook(() => useNoteAutosave({ key, save }), { wrapper });
    act(() => { result.current.schedule("attempted public write"); });
    await act(async () => { await result.current.retry(); await result.current.flush(); unmount(); });
    await advance();
    expect(save).not.toHaveBeenCalled();
    expect(readDraft(key)).toBe("private draft");
    expect(result.current.status).toBe("saved");
  });

  it("shares status and bytes across Strict Mode effect replays", async () => {
    const key = documentKey();
    const save = vi.fn().mockResolvedValue({ ok: true });
    const wrapper = ({ children }: PropsWithChildren) => <StrictMode>{children}</StrictMode>;
    const first = renderHook(() => useNoteAutosave({ key, save }), { wrapper });
    await act(async () => { await Promise.resolve(); });
    const second = renderHook(() => useNoteAutosave({ key, save }), { wrapper });
    act(() => { first.result.current.schedule("shared bytes"); });
    expect(second.result.current.status).toBe("pending");
    expect(second.result.current.content).toBe("shared bytes");
    await advance();
    expect(save).toHaveBeenCalledExactlyOnceWith("shared bytes");
    expect(first.result.current.status).toBe("saved");
    expect(second.result.current.status).toBe("saved");
  });

  it("keeps an unsent owner draft private when readonly mode replaces edit mode on the same document", async () => {
    const key = documentKey();
    const save = vi.fn().mockResolvedValue({ ok: true });
    let readonly = false;
    const wrapper = ({ children }: PropsWithChildren) => (
      <ViewerModeProvider value={{ mode: readonly ? "readonly" : "edit" }}>{children}</ViewerModeProvider>
    );
    const { result, rerender } = renderHook(() => useNoteAutosave({ key, save }), { wrapper });
    const oldSchedule = result.current.schedule;
    const oldFlush = result.current.flush;
    act(() => { result.current.schedule("private owner bytes"); });
    readonly = true;
    rerender();
    expect(result.current.content).toBeUndefined();
    await act(async () => {
      oldSchedule("attempted readonly edit");
      await oldFlush();
      window.dispatchEvent(new Event("pagehide"));
    });
    await advance();
    expect(save).not.toHaveBeenCalled();
    expect(readDraft(key)).toBe("private owner bytes");

    readonly = false;
    rerender();
    expect(result.current.content).toBe("private owner bytes");
    expect(result.current.status).toBe("pending");
    await advance();
    expect(save).toHaveBeenCalledExactlyOnceWith("private owner bytes");
    expect(result.current.status).toBe("saved");
  });
});
