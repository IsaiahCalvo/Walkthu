// @vitest-environment jsdom

import type { Dispatch } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { ViewerModeProvider } from "../viewer-mode";
import { draftKey } from "./pin-draft-persistence";
import type { PinLayerAction } from "./pin-state";
import {
  POPUP_NOTES_DEBOUNCE_MS,
  usePopupNotes,
} from "./use-popup-notes";

vi.mock("@/app/actions/node-actions", () => ({
  upsertNodeNotesAction: vi.fn(),
}));

const EMPTY_DOC = JSON.stringify({
  type: "doc",
  content: [{ type: "paragraph" }],
});
const NON_EMPTY_DOC = JSON.stringify({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Node note" }],
    },
  ],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const upsertNodeNotesMock = vi.mocked(upsertNodeNotesAction);

function HookHarness({
  walkthroughId = "walkthrough-1",
  nodeId = "node-1",
  notes = null,
  recentNoteText,
  dispatch = vi.fn(),
}: {
  walkthroughId?: string;
  nodeId?: string;
  notes?: { text: string | null } | null;
  recentNoteText?: string | null;
  dispatch?: Dispatch<PinLayerAction>;
}) {
  const {
    content,
    focusRequestId,
    handleNotesChange,
    hasExistingNotes,
    requestFocus,
    saveState,
    saveError,
    retrySave,
  } = usePopupNotes({
    walkthroughId,
    nodeId,
    notes,
    recentNoteText,
    dispatch,
  });

  return (
    <div>
      <output data-testid="content">{content ?? ""}</output>
      <output data-testid="focus">{focusRequestId}</output>
      <output data-testid="has-existing">{String(hasExistingNotes)}</output>
      <output data-testid="save-state">{saveState}</output>
      <output data-testid="save-error">{saveError}</output>
      <button type="button" onClick={() => handleNotesChange(NON_EMPTY_DOC)}>
        Write
      </button>
      <button type="button" onClick={() => handleNotesChange(EMPTY_DOC)}>
        Clear
      </button>
      <button type="button" onClick={requestFocus}>
        Focus
      </button>
      <button type="button" onClick={() => { void retrySave(); }}>
        Retry
      </button>
    </div>
  );
}

describe("usePopupNotes", () => {
  beforeEach(() => {
    window.localStorage.clear();
    upsertNodeNotesMock.mockResolvedValue({
      ok: true,
      updatedAt: "2026-05-29T12:00:00Z",
    });
  });

  afterEach(async () => {
    await act(async () => { cleanup(); });
    vi.clearAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("prefers a local node draft over recent session text and saved notes", () => {
    window.localStorage.setItem(
      draftKey.node("walkthrough-1", "node-1", "notes"),
      NON_EMPTY_DOC,
    );

    render(
      <HookHarness notes={{ text: "saved text" }} recentNoteText="recent text" />,
    );

    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    expect(screen.getByTestId("has-existing").textContent).toBe("true");
  });

  it("hydrates saved node notes when full server details arrive after the initial empty payload", () => {
    const { rerender } = render(<HookHarness />);
    expect(screen.getByTestId("content").textContent).toBe("");

    rerender(<HookHarness notes={{ text: NON_EMPTY_DOC }} />);

    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    expect(screen.getByTestId("has-existing").textContent).toBe("true");
    expect(upsertNodeNotesMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(draftKey.node("walkthrough-1", "node-1", "notes"))).toBeNull();
  });

  it("preserves a newer node draft when delayed server notes arrive", () => {
    const { rerender } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));

    rerender(<HookHarness notes={{ text: EMPTY_DOC }} />);

    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    expect(window.localStorage.getItem(draftKey.node("walkthrough-1", "node-1", "notes"))).toBe(NON_EMPTY_DOC);
  });

  it("keeps acknowledged local node notes when an older full payload arrives after the draft was cleared", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    await act(async () => { vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS); });
    expect(window.localStorage.getItem(draftKey.node("walkthrough-1", "node-1", "notes"))).toBeNull();

    rerender(<HookHarness notes={{ text: EMPTY_DOC }} />);

    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    expect(screen.getByTestId("save-state").textContent).toBe("saved");
    expect(upsertNodeNotesMock).toHaveBeenCalledTimes(1);
  });

  it("hydrates delayed readonly node notes without reading owner recovery content", () => {
    const key = draftKey.node("walkthrough-1", "node-1", "notes");
    window.localStorage.setItem(key, "Private recovery draft");
    const { rerender } = render(<ViewerModeProvider value={{ mode: "readonly" }}>
      <HookHarness recentNoteText="Private session text" />
    </ViewerModeProvider>);
    expect(screen.getByTestId("content").textContent).toBe("");

    rerender(<ViewerModeProvider value={{ mode: "readonly" }}>
      <HookHarness notes={{ text: NON_EMPTY_DOC }} recentNoteText="Private session text" />
    </ViewerModeProvider>);

    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    expect(upsertNodeNotesMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(key)).toBe("Private recovery draft");
  });

  it("updates drafts, optimistic state, focus requests, and note count events", () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const events: CustomEvent[] = [];
    const removeNotesChanged = addWalkthroughEventListener(
      "walkthrough.notes.changed",
      (event) => events.push(event),
    );

    render(<HookHarness dispatch={dispatch} />);

    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(screen.getByTestId("focus").textContent).toBe("2");
    expect(
      window.localStorage.getItem(
        draftKey.node("walkthrough-1", "node-1", "notes"),
      ),
    ).toBe(EMPTY_DOC);
    expect(dispatch).toHaveBeenCalledWith({
      type: "NODE_NOTES_OPTIMISTIC",
      pinId: "node-1",
      text: NON_EMPTY_DOC,
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "NODE_NOTES_OPTIMISTIC",
      pinId: "node-1",
      text: EMPTY_DOC,
    });
    expect(events.map((event) => event.detail)).toEqual([
      {
        walkthroughId: "walkthrough-1",
        scope: "node",
        id: "node-1",
        delta: 1,
      },
      {
        walkthroughId: "walkthrough-1",
        scope: "node",
        id: "node-1",
        delta: -1,
      },
    ]);

    removeNotesChanged();
  });

  it("debounces saves, clears the local draft, and emits saved events", async () => {
    vi.useFakeTimers();
    const events: CustomEvent[] = [];
    const removeNotesSaved = addWalkthroughEventListener(
      "walkthrough.notes.saved",
      (event) => events.push(event),
    );

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));

    act(() => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS - 1);
    });
    expect(upsertNodeNotesMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(upsertNodeNotesMock).toHaveBeenCalledWith({
      nodeId: "node-1",
      text: NON_EMPTY_DOC,
    });
    expect(
      window.localStorage.getItem(
        draftKey.node("walkthrough-1", "node-1", "notes"),
      ),
    ).toBeNull();
    expect(events.map((event) => event.detail)).toEqual([
      { walkthroughId: "walkthrough-1", scope: "node", id: "node-1" },
    ]);

    removeNotesSaved();
  });

  it("serializes overlapping saves and preserves the newer draft until it is saved", async () => {
    vi.useFakeTimers();
    const first = deferred<{ ok: true; updatedAt: string }>();
    const second = deferred<{ ok: true; updatedAt: string }>();
    upsertNodeNotesMock
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));

    await act(async () => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(upsertNodeNotesMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
    });

    const notesKey = draftKey.node("walkthrough-1", "node-1", "notes");
    expect(upsertNodeNotesMock).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(notesKey)).toBe(EMPTY_DOC);

    await act(async () => {
      first.resolve({ ok: true, updatedAt: "2026-05-29T12:00:00Z" });
      await first.promise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(upsertNodeNotesMock).toHaveBeenCalledTimes(2);
    expect(upsertNodeNotesMock).toHaveBeenLastCalledWith({
      nodeId: "node-1",
      text: EMPTY_DOC,
    });
    expect(window.localStorage.getItem(notesKey)).toBe(EMPTY_DOC);

    await act(async () => {
      second.resolve({ ok: true, updatedAt: "2026-05-29T12:00:01Z" });
      await second.promise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(window.localStorage.getItem(notesKey)).toBeNull();
  });

  it("flushes the pending debounced save on unmount", async () => {
    vi.useFakeTimers();

    const { unmount } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    await act(async () => { unmount(); });
    await act(async () => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS);
    });

    expect(upsertNodeNotesMock).toHaveBeenCalledExactlyOnceWith({ nodeId: "node-1", text: NON_EMPTY_DOC });
    expect(window.localStorage.getItem(draftKey.node("walkthrough-1", "node-1", "notes"))).toBeNull();
  });

  it("reports failed saves, retains the draft, and lets the user retry", async () => {
    vi.useFakeTimers();
    upsertNodeNotesMock.mockResolvedValueOnce({ ok: false, reason: "Write access lost." });
    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    await act(async () => { vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS); });
    expect(screen.getByTestId("save-state").textContent).toBe("error");
    expect(screen.getByTestId("save-error").textContent).toBe("Write access lost.");
    expect(window.localStorage.getItem(draftKey.node("walkthrough-1", "node-1", "notes"))).toBe(NON_EMPTY_DOC);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retry" })); });
    expect(screen.getByTestId("save-state").textContent).toBe("saved");
    expect(upsertNodeNotesMock).toHaveBeenCalledTimes(2);
  });

  it("rehydrates a different node without carrying over the previous node's content", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    await act(async () => { rerender(<HookHarness nodeId="node-2" notes={{ text: "Second node" }} />); });
    expect(screen.getByTestId("content").textContent).toBe("Second node");
    expect(upsertNodeNotesMock).toHaveBeenCalledExactlyOnceWith({ nodeId: "node-1", text: NON_EMPTY_DOC });
  });

  it("ignores private drafts and edits in readonly viewer mode", async () => {
    vi.useFakeTimers();
    const key = draftKey.node("walkthrough-1", "node-1", "notes");
    window.localStorage.setItem(key, "Private draft");
    const dispatch = vi.fn();
    render(<ViewerModeProvider value={{ mode: "readonly" }}>
      <HookHarness notes={{ text: "Shared note" }} recentNoteText="Private recent text" dispatch={dispatch} />
    </ViewerModeProvider>);
    expect(screen.getByTestId("content").textContent).toBe("Shared note");
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    await act(async () => { vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS); });
    expect(dispatch).not.toHaveBeenCalled();
    expect(upsertNodeNotesMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(key)).toBe("Private draft");
  });

  it("hides the owner draft if the same mounted note changes to readonly mode", async () => {
    vi.useFakeTimers();
    const key = draftKey.node("walkthrough-1", "node-1", "notes");
    const { rerender } = render(<ViewerModeProvider value={{ mode: "edit" }}><HookHarness notes={{ text: "Shared note" }} /></ViewerModeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    expect(screen.getByTestId("content").textContent).toBe(NON_EMPTY_DOC);
    rerender(<ViewerModeProvider value={{ mode: "readonly" }}><HookHarness notes={{ text: "Shared note" }} recentNoteText="Private recent text" /></ViewerModeProvider>);
    expect(screen.getByTestId("content").textContent).toBe("Shared note");
    await act(async () => { vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS); });
    expect(upsertNodeNotesMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(key)).toBe(NON_EMPTY_DOC);
  });
});
