// @vitest-environment jsdom

import type { Dispatch } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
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
      <button type="button" onClick={() => handleNotesChange(NON_EMPTY_DOC)}>
        Write
      </button>
      <button type="button" onClick={() => handleNotesChange(EMPTY_DOC)}>
        Clear
      </button>
      <button type="button" onClick={requestFocus}>
        Focus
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

  afterEach(() => {
    cleanup();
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

  it("updates drafts, optimistic state, focus requests, and note count events", () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const events: CustomEvent[] = [];
    const onNotesChanged = (event: Event) => {
      events.push(event as CustomEvent);
    };
    window.addEventListener("walkthrough.notes.changed", onNotesChanged);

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

    window.removeEventListener("walkthrough.notes.changed", onNotesChanged);
  });

  it("debounces saves, clears the local draft, and emits saved events", async () => {
    vi.useFakeTimers();
    const events: CustomEvent[] = [];
    const onNotesSaved = (event: Event) => {
      events.push(event as CustomEvent);
    };
    window.addEventListener("walkthrough.notes.saved", onNotesSaved);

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

    window.removeEventListener("walkthrough.notes.saved", onNotesSaved);
  });

  it("cleans up the pending debounced save on unmount", () => {
    vi.useFakeTimers();

    const { unmount } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    unmount();

    act(() => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS);
    });

    expect(upsertNodeNotesMock).not.toHaveBeenCalled();
  });
});
