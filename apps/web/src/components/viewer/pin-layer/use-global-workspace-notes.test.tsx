// @vitest-environment jsdom

import type { Dispatch } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { upsertWalkthroughNotesAction } from "@/app/actions/node-actions";
import { draftKey } from "./pin-draft-persistence";
import type { PinLayerAction } from "./pin-state";
import {
  GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS,
  useGlobalWorkspaceNotes,
} from "./use-global-workspace-notes";

vi.mock("@/app/actions/node-actions", () => ({
  upsertWalkthroughNotesAction: vi.fn(),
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
      content: [{ type: "text", text: "Walkthrough note" }],
    },
  ],
});

const upsertWalkthroughNotesMock = vi.mocked(upsertWalkthroughNotesAction);

function HookHarness({
  walkthroughId = "walkthrough-1",
  notes = null,
  recentText,
  dispatch = vi.fn(),
}: {
  walkthroughId?: string;
  notes?: { text: string | null } | null;
  recentText?: string | null;
  dispatch?: Dispatch<PinLayerAction>;
}) {
  const { content, handleNotesChange } = useGlobalWorkspaceNotes({
    walkthroughId,
    notes,
    recentText,
    dispatch,
  });

  return (
    <div>
      <output data-testid="content">{content ?? ""}</output>
      <button type="button" onClick={() => handleNotesChange(NON_EMPTY_DOC)}>
        Write
      </button>
      <button type="button" onClick={() => handleNotesChange(EMPTY_DOC)}>
        Clear
      </button>
    </div>
  );
}

describe("useGlobalWorkspaceNotes", () => {
  beforeEach(() => {
    window.localStorage.clear();
    upsertWalkthroughNotesMock.mockResolvedValue({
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

  it("prefers a local draft over recent session text and saved notes", () => {
    window.localStorage.setItem(draftKey.drawer("walkthrough-1"), "draft text");

    render(
      <HookHarness notes={{ text: "saved text" }} recentText="recent text" />,
    );

    expect(screen.getByTestId("content").textContent).toBe("draft text");
  });

  it("updates drafts, optimistic state, and note count events as content empties or fills", () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const events: CustomEvent[] = [];
    const onNotesChanged = (event: Event) => {
      events.push(event as CustomEvent);
    };
    window.addEventListener("walkthrough.notes.changed", onNotesChanged);

    render(<HookHarness dispatch={dispatch} />);

    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(window.localStorage.getItem(draftKey.drawer("walkthrough-1"))).toBe(
      EMPTY_DOC,
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: "WALKTHROUGH_NOTES_OPTIMISTIC",
      text: NON_EMPTY_DOC,
    });
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "WALKTHROUGH_NOTES_OPTIMISTIC",
      text: EMPTY_DOC,
    });
    expect(events.map((event) => event.detail)).toEqual([
      {
        walkthroughId: "walkthrough-1",
        scope: "walkthrough",
        id: "walkthrough-1",
        delta: 1,
      },
      {
        walkthroughId: "walkthrough-1",
        scope: "walkthrough",
        id: "walkthrough-1",
        delta: -1,
      },
    ]);

    window.removeEventListener("walkthrough.notes.changed", onNotesChanged);
  });

  it("debounces saves and clears the local draft after a successful save", async () => {
    vi.useFakeTimers();

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));

    act(() => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS - 1);
    });
    expect(upsertWalkthroughNotesMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(upsertWalkthroughNotesMock).toHaveBeenCalledWith({
      walkthroughId: "walkthrough-1",
      text: NON_EMPTY_DOC,
    });
    expect(window.localStorage.getItem(draftKey.drawer("walkthrough-1"))).toBeNull();
  });

  it("cleans up the pending debounced save on unmount", () => {
    vi.useFakeTimers();

    const { unmount } = render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Write" }));
    unmount();

    act(() => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
    });

    expect(upsertWalkthroughNotesMock).not.toHaveBeenCalled();
  });
});
