// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotesEngineFactory, NotesEngineOptions, NotesEngineSession, NotesEngineState } from "@walkthrough/notes-engine";
import { NOTES_ENGINE_VERSION } from "@walkthrough/shared";
import { ViewerModeProvider } from "../viewer/viewer-mode";
import { ViewerActiveStateProvider } from "../viewer/viewer-active-state";
import { readDraft } from "../viewer/pin-layer/pin-draft-persistence";
import { flushPageNoteSaves, useNoteAutosave, type NoteSaveResult } from "../viewer/pin-layer/use-note-autosave";
import { NotesEditor } from "./notes-editor";
import { NotesSourceReadyProvider } from "./notes-source-state";
import { loadNotesEngine } from "./load-notes-engine";

vi.mock("./load-notes-engine", () => ({ loadNotesEngine: vi.fn() }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function canvas(text: string) {
  return JSON.stringify({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION, update: "AQID", summary: { text, blockCount: 2, shapeCount: 0 } });
}

const legacy = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

function editorState(options: NotesEngineOptions): NotesEngineState {
  return {
    mode: options.mode ?? "canvas", tool: "select", subTool: null, selectionKind: "none",
    canUndo: false, canRedo: false, zoom: 1, readOnly: options.readOnly === true,
    style: { color: "#d8eee0", width: 2, opacity: 1, fillColor: "#506c5a", fillOpacity: .35, lineStyle: "solid", arrowhead: "open", arrowEnds: "end", eraserMode: "partial", eraserSize: 24, bold: false, italic: false, underline: false, strike: false },
    capabilities: { tools: { select: true, pan: true }, commands: {}, partialErase: false, media: false },
  };
}

function nativeSession(options: NotesEngineOptions) {
  let pending: string | null = null;
  let current = options.content && options.content.startsWith('{"type":"walkthru-notes"') ? options.content : canvas("Imported note");
  const session = {
    setMode: vi.fn(async () => {}), setTool: vi.fn(), execute: vi.fn(() => false), setStyle: vi.fn(),
    zoomTo: vi.fn(), fit: vi.fn(), home: vi.fn(), undo: vi.fn(), redo: vi.fn(), focus: vi.fn(),
    getContent: vi.fn(() => current), getState: vi.fn(() => editorState(options)),
    applyContent: vi.fn(async (next: string) => { current = next; }),
    flush: vi.fn(() => {
      if (pending !== null) { current = pending; pending = null; options.onChange?.(current); }
    }),
    setActive: vi.fn((active: boolean) => {
      if (!active && pending !== null) { current = pending; pending = null; options.onChange?.(current); }
    }),
    dispose: vi.fn(() => {
      // Native serialization is debounced; disposal delivers its outstanding bytes.
      if (pending !== null) { current = pending; pending = null; options.onChange?.(current); }
    }),
  } satisfies NotesEngineSession;
  return { options, session, queueNativeEdit: (next: string) => { pending = next; } };
}

type NativeSession = ReturnType<typeof nativeSession>;
let sessions: NativeSession[];
let factory: NotesEngineFactory;
let nextDocument = 0;
const documentKey = () => `notes-component:${++nextDocument}`;
const originalDialogMethods = {
  show: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "show"),
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal"),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close"),
};

function AutosaveEditor({ documentId, content = null, density = "full", active = true, save, onChange, onFlush }: {
  documentId: string; content?: string | null; density?: "compact" | "full"; active?: boolean;
  save: (content: string) => Promise<NoteSaveResult>; onChange?: (content: string) => void; onFlush?: () => void;
}) {
  const autosave = useNoteAutosave({ key: documentId, save });
  return <NotesEditor documentId={documentId} content={autosave.content ?? content} placeholder="Notes" density={density} active={active}
    onChange={(next) => { onChange?.(next); autosave.schedule(next); }}
    onFlushSave={() => { onFlush?.(); return autosave.flush(); }} />;
}

beforeEach(() => {
  window.localStorage.clear();
  sessions = [];
  factory = {
    canImportLegacy: vi.fn(() => true),
    create: vi.fn(async (options: NotesEngineOptions) => {
      const created = nativeSession(options);
      sessions.push(created);
      return created.session;
    }),
  };
  vi.mocked(loadNotesEngine).mockReset().mockResolvedValue(factory);
  Object.defineProperty(HTMLDialogElement.prototype, "show", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = true; }) });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = true; }) });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = false; }) });
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 0)));
});

afterEach(async () => {
  await act(async () => { cleanup(); });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const [name, descriptor] of Object.entries(originalDialogMethods)) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
  window.localStorage.clear();
});

describe("NotesEditor native lifecycle", () => {
  it("saves final native bytes when a compact editor closes before native and autosave debounces", async () => {
    const key = documentKey();
    const acknowledgement = deferred<NoteSaveResult>();
    const save = vi.fn(() => acknowledgement.promise);
    const changed = vi.fn();
    const flushed = vi.fn();
    const { unmount } = render(<AutosaveEditor documentId={key} density="compact" save={save} onChange={changed} onFlush={flushed} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Notes editor" }));
    await waitFor(() => expect(factory.create).toHaveBeenCalledOnce());
    const finalBytes = canvas("Last keystroke before close");
    sessions[0].queueNativeEdit(finalBytes);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close expanded Notes" })); });
    expect(sessions[0].session.dispose).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledExactlyOnceWith(finalBytes);
    expect(save).toHaveBeenCalledExactlyOnceWith(finalBytes);
    expect(flushed.mock.invocationCallOrder.some((order) => order > changed.mock.invocationCallOrder[0])).toBe(true);
    expect(readDraft(key)).toBe(finalBytes);
    expect(screen.queryByRole("dialog", { name: "Expanded Notes" })).toBeNull();
    await act(async () => { unmount(); acknowledgement.resolve({ ok: true }); });
    expect(readDraft(key)).toBeNull();
  });

  it("flushes bytes emitted by native disposal when the editor unmounts", async () => {
    const key = documentKey();
    const save = vi.fn().mockResolvedValue({ ok: true });
    const { unmount } = render(<AutosaveEditor documentId={key} save={save} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const finalBytes = canvas("Closing the drawer immediately");
    sessions[0].queueNativeEdit(finalBytes);
    await act(async () => { unmount(); });
    expect(sessions[0].session.dispose).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledExactlyOnceWith(finalBytes);
    expect(readDraft(key)).toBeNull();
  });

  it("keeps disposal and save callbacks scoped to the previous document during a switch", async () => {
    const firstKey = documentKey(), nextKey = documentKey();
    const acknowledgement = deferred<NoteSaveResult>();
    const firstSave = vi.fn(() => acknowledgement.promise);
    const nextSave = vi.fn().mockResolvedValue({ ok: true });
    const { rerender } = render(<AutosaveEditor documentId={firstKey} save={firstSave} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const firstBytes = canvas("Final bytes belong to the first pin");
    sessions[0].queueNativeEdit(firstBytes);
    await act(async () => { rerender(<AutosaveEditor documentId={nextKey} save={nextSave} />); });
    await waitFor(() => expect(sessions).toHaveLength(2));
    expect(firstSave).toHaveBeenCalledExactlyOnceWith(firstBytes);
    expect(nextSave).not.toHaveBeenCalled();
    expect(readDraft(firstKey)).toBe(firstBytes);
    expect(readDraft(nextKey)).toBeNull();
    expect(sessions[1].options.id).toBe(`edit:${nextKey}`);
    await act(async () => { acknowledgement.resolve({ ok: true }); });
  });

  it("does not start an editor when its runtime finishes loading after unmount", async () => {
    const runtime = deferred<NotesEngineFactory>();
    vi.mocked(loadNotesEngine).mockReturnValue(runtime.promise);
    const change = vi.fn();
    const { unmount } = render(<NotesEditor documentId={documentKey()} content={null} placeholder="Notes" density="full" onChange={change} />);
    unmount();
    await act(async () => { runtime.resolve(factory); });
    expect(factory.create).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it.each(["unmount", "switch"])("disposes a session created after %s without emitting obsolete content", async (operation) => {
    const creation = deferred<NotesEngineSession>();
    let lateSession!: NativeSession;
    vi.mocked(factory.create).mockImplementationOnce((options) => {
      lateSession = nativeSession(options);
      return creation.promise;
    });
    const change = vi.fn();
    const firstId = documentKey();
    const { unmount, rerender } = render(<NotesEditor documentId={firstId} content={null} placeholder="Notes" density="full" onChange={change} />);
    await waitFor(() => expect(factory.create).toHaveBeenCalledOnce());
    lateSession.queueNativeEdit(canvas("Obsolete pending editor"));
    if (operation === "unmount") unmount();
    else rerender(<NotesEditor documentId={documentKey()} content={null} placeholder="Notes" density="full" onChange={change} />);
    await act(async () => { creation.resolve(lateSession.session); });
    expect(lateSession.session.dispose).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
    if (operation === "switch") {
      expect(factory.create).toHaveBeenCalledTimes(2);
      expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    }
  });

  it("applies newer incoming content when native state arrives before creation resolves with the same mode", async () => {
    const creation = deferred<NotesEngineSession>();
    let opening!: NativeSession;
    vi.mocked(factory.create).mockImplementationOnce((options) => {
      opening = nativeSession(options);
      options.onState?.(editorState(options));
      return creation.promise;
    });
    const id = documentKey(), firstContent = canvas("Older server content"), latestContent = canvas("Newer server content");
    const changed = vi.fn();
    const { rerender } = render(<NotesEditor documentId={id} content={firstContent} placeholder="Notes" density="full" onChange={changed} />);
    await waitFor(() => expect(factory.create).toHaveBeenCalledOnce());
    expect(screen.queryByRole("toolbar", { name: "Canvas history and zoom" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start typing" })).toBeNull();
    rerender(<NotesEditor documentId={id} content={latestContent} placeholder="Notes" density="full" onChange={changed} />);
    await act(async () => { creation.resolve(opening.session); });
    await waitFor(() => expect(opening.session.applyContent).toHaveBeenCalledExactlyOnceWith(latestContent));
    expect(changed).not.toHaveBeenCalled();
  });

  it("expands the same native host and session without losing tool, selection or history", async () => {
    const id = documentKey();
    const change = vi.fn();
    const { unmount } = render(<NotesEditor documentId={id} content={canvas("Existing note")} placeholder="Notes" density="full" onChange={change} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const host = sessions[0].options.host;
    fireEvent.click(screen.getByRole("button", { name: "Expand Notes" }));
    expect(host.closest("dialog")).toBe(screen.getByRole("dialog", { name: "Expanded Notes" }));
    expect(host.isConnected).toBe(true);
    expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close expanded Notes" }));
    expect(screen.queryByRole("dialog", { name: "Expanded Notes" })).toBeNull();
    expect(factory.create).toHaveBeenCalledOnce();
    expect(sessions[0].options.host).toBe(host);
    expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    unmount();
    expect(sessions[0].session.dispose).toHaveBeenCalledOnce();
  });
});

describe("NotesEditor single sheet", () => {
  it("keeps the note scope visible through expansion", async () => {
    render(<NotesEditor documentId={documentKey()} scopeLabel="General Notes" content={canvas("Customer requests")} placeholder="Notes" density="full" onChange={vi.fn()} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(screen.getByText("General Notes").closest("header")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand Notes" }));
    expect(screen.getByRole("dialog", { name: "Expanded Notes" }).textContent).toContain("General Notes");
    expect(factory.create).toHaveBeenCalledOnce();
  });

  it("offers return to the sheet start in view-only mode without changing the document", async () => {
    const changed = vi.fn();
    render(<NotesEditor documentId={documentKey()} content={canvas("Shared sheet")} placeholder="Notes" density="full" readOnly onChange={changed} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Canvas zoom" }));
    fireEvent.click(screen.getByRole("button", { name: "Go to start" }));
    expect(sessions[0].session.home).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Start typing" })).toBeNull();
  });

  it("reports canvas focus without an extra typing button on the empty sheet", async () => {
    const onFocus = vi.fn();
    render(<NotesEditor documentId={documentKey()} content={null} placeholder="Notes" density="full" onChange={vi.fn()} onFocus={onFocus} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    await act(async () => { sessions[0].options.onState?.({ ...editorState(sessions[0].options), tool: "draw", subTool: "pen", selectionKind: "ink" }); });
    const host = sessions[0].options.host;
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    host.append(canvas);
    canvas.focus();
    expect(document.activeElement).toBe(canvas);
    expect(host.parentElement?.getAttribute("data-tool")).toBe("draw");
    expect(onFocus).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Start typing" })).toBeNull();
  });

  it("shows native buffered edits as unsaved while keeping save errors above pending changes", async () => {
    const id = documentKey(), changed = vi.fn(), content = canvas("Saved sheet");
    const view = render(<NotesEditor documentId={id} content={content} saveState="saved" placeholder="Notes" density="full" onChange={changed} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Notes sync status: Saved. Show details." })).toBeTruthy();
    await act(async () => { sessions[0].options.onState?.({ ...editorState(sessions[0].options), pendingNativeChanges: true }); });
    expect(screen.getByRole("button", { name: "Notes sync status: Unsaved changes. Show details." })).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
    view.rerender(<NotesEditor documentId={id} content={content} saveState="error" placeholder="Notes" density="full" onChange={changed} />);
    expect(screen.getByRole("button", { name: "Notes sync status: Couldn't save. Show details." })).toBeTruthy();
    view.rerender(<NotesEditor documentId={id} content={content} saveState="saved" placeholder="Notes" density="full" onChange={changed} />);
    await act(async () => { sessions[0].options.onState?.({ ...editorState(sessions[0].options), pendingNativeChanges: false }); });
    expect(screen.getByRole("button", { name: "Notes sync status: Saved. Show details." })).toBeTruthy();
  });

  it("keeps view-only status even if native pending state is reported", async () => {
    render(<NotesEditor documentId={documentKey()} content={canvas("Shared sheet")} saveState="saved" placeholder="Notes" density="full" readOnly onChange={vi.fn()} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    await act(async () => { sessions[0].options.onState?.({ ...editorState(sessions[0].options), pendingNativeChanges: true }); });
    expect(screen.getByRole("button", { name: "Notes sync status: View only. Show details." })).toBeTruthy();
  });

  it("waits for full saved details before opening a mutable blank editor", async () => {
    const id = documentKey(), changed = vi.fn(), saved = canvas("Full saved content");
    const view = render(<NotesSourceReadyProvider ready={false}>
      <NotesEditor documentId={id} content={null} placeholder="Notes" density="full" onChange={changed} />
    </NotesSourceReadyProvider>);
    expect(screen.getByRole("status").textContent).toBe("Loading saved notes…");
    expect(view.container.querySelector("[data-notes-engine-host]")).toBeNull();
    expect(loadNotesEngine).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    view.rerender(<NotesSourceReadyProvider ready>
      <NotesEditor documentId={id} content={saved} placeholder="Notes" density="full" onChange={changed} />
    </NotesSourceReadyProvider>);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(sessions[0].options.content).toBe(saved);
    expect(changed).not.toHaveBeenCalled();
    const history = screen.getByRole("toolbar", { name: "Canvas history and zoom" });
    expect(history.closest("header")).toBeTruthy();
    expect(screen.getAllByRole("toolbar", { name: "Canvas history and zoom" })).toHaveLength(1);
  });

  it("keeps recovered draft content usable while full saved details are loading", async () => {
    const draft = canvas("Recovered local sheet"), changed = vi.fn();
    render(<NotesSourceReadyProvider ready={false}>
      <NotesEditor documentId={documentKey()} content={draft} saveState="pending" placeholder="Notes" density="full" onChange={changed} />
    </NotesSourceReadyProvider>);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(sessions[0].options.content).toBe(draft);
    expect(screen.queryByText("Loading saved notes…")).toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it("suspends Notes in a cached inactive walkthrough even when its Notes tab stays selected", async () => {
    const id = documentKey();
    const changed = vi.fn();
    const { rerender } = render(<ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-a", isActive: true }}>
      <NotesEditor documentId={id} content={null} placeholder="Notes" density="full" onChange={changed} />
    </ViewerActiveStateProvider>);
    await waitFor(() => expect(sessions).toHaveLength(1));
    rerender(<ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-a", isActive: false }}>
      <NotesEditor documentId={id} content={null} placeholder="Notes" density="full" onChange={changed} />
    </ViewerActiveStateProvider>);
    expect(sessions[0].session.setActive).toHaveBeenLastCalledWith(false);
    expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    expect(factory.create).toHaveBeenCalledOnce();
  });

  it("always opens the infinite canvas without a document view selector", async () => {
    render(<NotesEditor documentId={documentKey()} content={null} placeholder="Notes" density="full" onChange={vi.fn()} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(sessions[0].options.mode).toBe("canvas");
    expect(screen.queryByRole("button", { name: "Document" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Canvas" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start typing" })).toBeNull();
  });

  it("saves the last native keystroke when expanded Notes closes without recreating the editor", async () => {
    const key = documentKey();
    const save = vi.fn().mockResolvedValue({ ok: true });
    render(<AutosaveEditor documentId={key} save={save} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Expand Notes" }));
    const pending = canvas("Last keystroke before shrinking");
    sessions[0].queueNativeEdit(pending);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close expanded Notes" })); });
    expect(sessions[0].session.flush).toHaveBeenCalledOnce();
    expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    expect(factory.create).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledExactlyOnceWith(pending);
    expect(readDraft(key)).toBeNull();
  });

  it("suspends hidden Notes and flushes pending bytes without discarding the native session", async () => {
    const key = documentKey();
    const acknowledgement = deferred<NoteSaveResult>();
    const save = vi.fn(() => acknowledgement.promise);
    const { rerender } = render(<AutosaveEditor documentId={key} save={save} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const pending = canvas("Final keystroke before changing tabs");
    sessions[0].queueNativeEdit(pending);
    await act(async () => { rerender(<AutosaveEditor documentId={key} save={save} active={false} />); });
    expect(sessions[0].session.setActive).toHaveBeenCalledWith(false);
    expect(sessions[0].session.dispose).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledExactlyOnceWith(pending);
    expect(readDraft(key)).toBe(pending);
    await act(async () => { rerender(<AutosaveEditor documentId={key} save={save} />); });
    expect(factory.create).toHaveBeenCalledOnce();
    expect(sessions[0].session.setActive).toHaveBeenLastCalledWith(true);
    await act(async () => { acknowledgement.resolve({ ok: true }); });
    expect(readDraft(key)).toBeNull();
  });

  it("suspends a native session that finishes opening after its rail is hidden", async () => {
    const creation = deferred<NotesEngineSession>();
    let opening!: NativeSession;
    vi.mocked(factory.create).mockImplementationOnce((options) => {
      opening = nativeSession(options);
      return creation.promise;
    });
    const id = documentKey();
    const { rerender } = render(<NotesEditor documentId={id} content={null} placeholder="Notes" density="full" onChange={vi.fn()} />);
    await waitFor(() => expect(factory.create).toHaveBeenCalledOnce());
    rerender(<NotesEditor documentId={id} content={null} placeholder="Notes" density="full" active={false} onChange={vi.fn()} />);
    await act(async () => { creation.resolve(opening.session); });
    expect(opening.session.setActive).toHaveBeenCalledWith(false);
    expect(opening.session.dispose).not.toHaveBeenCalled();
  });

  it("allows explicitly discarded older notes to start a new sheet", () => {
    const changed = vi.fn();
    render(<NotesEditor documentId={documentKey()} content={legacy("Old note")} placeholder="Notes" density="full" onChange={changed} />);
    expect(factory.create).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Open as canvas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start a new sheet" }));
    expect(changed).toHaveBeenCalledExactlyOnceWith("");
  });

  it("does not offer deletion in read-only older notes", () => {
    const changed = vi.fn();
    render(<NotesEditor documentId={documentKey()} content={legacy("Shared old note")} placeholder="Notes" density="full" readOnly onChange={changed} />);
    expect(screen.queryByRole("button", { name: "Start a new sheet" })).toBeNull();
    expect(changed).not.toHaveBeenCalled();
    expect(factory.create).not.toHaveBeenCalled();
  });

  it("retains unknown future content rather than silently resetting it", () => {
    const changed = vi.fn();
    render(<NotesEditor documentId={documentKey()} content={JSON.stringify({ type: "walkthru-notes", version: 999 })} placeholder="Notes" density="full" onChange={changed} />);
    expect(screen.getByRole("alert").textContent).toContain("original content is preserved");
    expect(screen.queryByRole("button", { name: "Start a new sheet" })).toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("NotesEditor read-only boundaries", () => {
  it("does not restore, overwrite or save an owner draft when viewing shared canvas content", async () => {
    const key = documentKey(), publicContent = canvas("Public shared content");
    window.localStorage.setItem(key, "private owner draft");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const save = vi.fn().mockResolvedValue({ ok: true });
    const change = vi.fn();
    const { unmount } = render(<ViewerModeProvider value={{ mode: "readonly" }}>
      <AutosaveEditor documentId={key} content={publicContent} save={save} onChange={change} />
    </ViewerModeProvider>);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(sessions[0].options).toEqual(expect.objectContaining({ id: `readonly:${key}`, content: publicContent, readOnly: true }));
    expect(getItem).not.toHaveBeenCalled();
    expect(screen.queryByRole("toolbar", { name: "Notes tools" })).toBeNull();
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => { sessions[0].options.onChange?.(canvas("Attempted read-only edit")); });
    sessions[0].queueNativeEdit(canvas("Attempted disposal edit"));
    await act(async () => { unmount(); });
    expect(change).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(readDraft(key)).toBe("private owner draft");
  });

  it("blocks old native callbacks and disposal bytes after a committed read-only transition", async () => {
    const key = documentKey();
    const ownerBytes = canvas("Private pending owner bytes");
    const save = vi.fn().mockResolvedValue({ ok: true });
    const changed = vi.fn();
    const { rerender, unmount } = render(<ViewerModeProvider value={{ mode: "edit" }}>
      <AutosaveEditor documentId={key} save={save} onChange={changed} />
    </ViewerModeProvider>);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const previous = sessions[0];
    act(() => { previous.options.onChange?.(ownerBytes); });
    expect(readDraft(key)).toBe(ownerBytes);
    previous.queueNativeEdit(canvas("Late disposal must be blocked"));
    rerender(<ViewerModeProvider value={{ mode: "readonly" }}>
      <AutosaveEditor documentId={key} content={canvas("Public content")} save={save} onChange={changed} />
    </ViewerModeProvider>);
    await waitFor(() => expect(sessions).toHaveLength(2));
    act(() => { previous.options.onChange?.(canvas("Late event must be blocked")); });
    expect(previous.session.dispose).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledExactlyOnceWith(ownerBytes);
    expect(sessions[1].options).toEqual(expect.objectContaining({ id: `readonly:${key}`, readOnly: true, content: canvas("Public content") }));
    expect(readDraft(key)).toBe(ownerBytes);
    await act(async () => { unmount(); });
    expect(save).not.toHaveBeenCalled();
    expect(readDraft(key)).toBe(ownerBytes);
  });
});


describe("Notes before page copy", () => {
  it("flushes the last native keystroke only for the selected node scopes", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    const otherSave = vi.fn().mockResolvedValue({ ok: true });
    render(<><AutosaveEditor documentId="walkthrough:copy-notes:node:selected:notes" save={save} />
      <AutosaveEditor documentId="walkthrough:copy-notes:node:other:notes" save={otherSave} /></>);
    await waitFor(() => expect(sessions).toHaveLength(2));
    const latest = canvas("Last character before copying");
    sessions[0].queueNativeEdit(latest);
    sessions[1].queueNativeEdit(canvas("Another page's pending note"));
    let saved = false;
    await act(async () => { saved = await flushPageNoteSaves("copy-notes", ["selected"]); });
    expect(saved).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith(latest);
    expect(sessions[0].session.flush).toHaveBeenCalledOnce();
    expect(sessions[1].session.flush).not.toHaveBeenCalled();
    expect(otherSave).not.toHaveBeenCalled();
  });

  it("blocks page copy on a failed Notes save and retries on the next copy request", async () => {
    const save = vi.fn().mockResolvedValueOnce({ ok: false, reason: "Offline" }).mockResolvedValue({ ok: true });
    const key = "walkthrough:copy-retry:node:selected:notes";
    render(<AutosaveEditor documentId={key} save={save} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const latest = canvas("Keep the failed copy draft");
    sessions[0].queueNativeEdit(latest);
    let saved = true;
    await act(async () => { saved = await flushPageNoteSaves("copy-retry", ["selected"]); });
    expect(saved).toBe(false);
    expect(readDraft(key)).toBe(latest);
    await act(async () => { saved = await flushPageNoteSaves("copy-retry", ["selected"]); });
    expect(saved).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
    expect(readDraft(key)).toBeNull();
  });

  it("never flushes a view-only native editor for a page-copy request", async () => {
    const changed = vi.fn();
    render(<NotesEditor documentId="walkthrough:copy-readonly:node:selected:notes" content={canvas("Shared note")}
      placeholder="Notes" density="full" readOnly onChange={changed} />);
    await waitFor(() => expect(sessions).toHaveLength(1));
    await act(async () => { await flushPageNoteSaves("copy-readonly", ["selected"]); });
    expect(sessions[0].session.flush).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});
