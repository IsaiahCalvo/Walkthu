// @vitest-environment jsdom

import type { Dispatch } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  updateNodeAction,
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
  type UpsertNodeNotesInput,
  type UpsertNodeNotesResult,
  type UpsertWalkthroughNotesInput,
  type UpsertWalkthroughNotesResult,
} from "@/app/actions/node-actions";
import { resendDrafts } from "./draft-resend";
import { NoteConflictBanner } from "./note-conflict-banner";
import {
  extractNotePreviewText,
  resetNoteSyncState,
} from "./note-conflict-store";
import {
  draftKey,
  readDraft,
  readDraftBaseVersion,
} from "./pin-draft-persistence";
import type { PinLayerAction } from "./pin-state";
import {
  GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS,
  useGlobalWorkspaceNotes,
} from "./use-global-workspace-notes";
import { POPUP_NOTES_DEBOUNCE_MS, usePopupNotes } from "./use-popup-notes";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
}));

const upsertWalkthroughNotesMock = vi.mocked(upsertWalkthroughNotesAction);
const upsertNodeNotesMock = vi.mocked(upsertNodeNotesAction);
const updateNodeMock = vi.mocked(updateNodeAction);

function doc(...lines: string[]): string {
  return JSON.stringify({
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    })),
  });
}

/**
 * In-memory versioned note server that mirrors public.upsert_walkthrough_note_content:
 * enforces optimistic version checks, counts matching lost-reply retries as saved,
 * and rejects stale writes with the newer stored note payload.
 */
function createVersionedNoteServer(initial: { text: string; version: number }) {
  let stored = {
    text: initial.text,
    version: initial.version,
    updatedAt: "2026-12-02T10:00:00Z",
  };
  let online = true;
  let dropNextReplyAfterCommit = false;

  const commit = async (input: {
    text: string;
    expectedVersion?: number;
  }): Promise<UpsertWalkthroughNotesResult> => {
    if (!online) {
      throw new Error("Failed to fetch");
    }

    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== stored.version
    ) {
      // Lost-reply case: stored text already matches the retried write at a newer version.
      if (
        stored.version > input.expectedVersion &&
        stored.text === input.text
      ) {
        return {
          ok: true,
          updatedAt: stored.updatedAt,
          version: stored.version,
        };
      }
      return {
        ok: false,
        reason: "Notes changed in another session. Review both versions to merge.",
        conflict: {
          currentText: stored.text,
          currentVersion: stored.version,
          currentUpdatedAt: stored.updatedAt,
        },
      };
    }

    stored = {
      text: input.text,
      version: stored.version + 1,
      updatedAt: `2026-12-02T10:0${stored.version}:00Z`,
    };

    if (dropNextReplyAfterCommit) {
      dropNextReplyAfterCommit = false;
      throw new Error("Network connection dropped after server commit");
    }

    return {
      ok: true,
      updatedAt: stored.updatedAt,
      version: stored.version,
    };
  };

  return {
    getStored: () => ({ ...stored }),
    setOnline: (value: boolean) => {
      online = value;
    },
    dropNextReply: () => {
      dropNextReplyAfterCommit = true;
    },
    saveFromOtherSession: (text: string) => {
      stored = {
        text,
        version: stored.version + 1,
        updatedAt: `2026-12-02T10:1${stored.version}:00Z`,
      };
    },
    walkthroughAction: (input: UpsertWalkthroughNotesInput) => commit(input),
    nodeAction: (input: UpsertNodeNotesInput): Promise<UpsertNodeNotesResult> =>
      commit(input),
  };
}

function WalkthroughNotesHarness({
  walkthroughId = "walk-1",
  notes,
  notesLoaded = true,
  dispatch = vi.fn(),
}: {
  walkthroughId?: string;
  notes: { text: string | null; version?: number } | null;
  notesLoaded?: boolean;
  dispatch?: Dispatch<PinLayerAction>;
}) {
  const {
    content,
    handleNotesChange,
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  } = useGlobalWorkspaceNotes({
    walkthroughId,
    notes,
    notesLoaded,
    dispatch,
  });

  return (
    <div>
      {conflict ? (
        <NoteConflictBanner
          conflict={conflict}
          busy={resolvingConflict}
          error={conflictActionError}
          onKeepBoth={handleKeepBoth}
          onSaveMyDraft={handleSaveMyDraft}
          onDiscardMyDraft={handleDiscardMyDraft}
        />
      ) : null}
      <output data-testid="editor-text">{extractNotePreviewText(content)}</output>
      <output data-testid="editor-raw">{content ?? ""}</output>
      <button
        type="button"
        onClick={() =>
          handleNotesChange(
            doc(
              "Shared baseline line.",
              "Confirm door wiring on the west wall.",
            ),
          )
        }
      >
        Append wiring line
      </button>
      <button
        type="button"
        onClick={() =>
          handleNotesChange(
            doc(
              "Shared baseline line.",
              "Confirm door wiring on the west wall.",
              "Follow-up offline edit.",
            ),
          )
        }
      >
        Append follow-up line
      </button>
    </div>
  );
}

function NodeNotesHarness({
  walkthroughId = "walk-1",
  nodeId = "node-1",
  notes,
  notesLoaded = true,
  dispatch = vi.fn(),
}: {
  walkthroughId?: string;
  nodeId?: string;
  notes: { text: string | null; version?: number } | null;
  notesLoaded?: boolean;
  dispatch?: Dispatch<PinLayerAction>;
}) {
  const {
    content,
    handleNotesChange,
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  } = usePopupNotes({
    walkthroughId,
    nodeId,
    notes,
    notesLoaded,
    dispatch,
  });

  return (
    <div>
      {conflict ? (
        <NoteConflictBanner
          conflict={conflict}
          busy={resolvingConflict}
          error={conflictActionError}
          density="compact"
          onKeepBoth={handleKeepBoth}
          onSaveMyDraft={handleSaveMyDraft}
          onDiscardMyDraft={handleDiscardMyDraft}
        />
      ) : null}
      <output data-testid="node-editor-text">
        {extractNotePreviewText(content)}
      </output>
      <button
        type="button"
        onClick={() =>
          handleNotesChange(
            doc("Camera 1", "Offline mount height note."),
          )
        }
      >
        Edit node offline
      </button>
    </div>
  );
}

describe("offline note reconnect conflict and lost-reply recovery (#579)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetNoteSyncState();
    updateNodeMock.mockResolvedValue({ ok: true, updatedAt: "now" });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
    resetNoteSyncState();
  });

  it("keeps both texts and shows conflict when A edits offline, B saves online, and A reconnects", async () => {
    vi.useFakeTimers();
    const sharedText = doc("Shared baseline line.");
    const sessionBText = doc(
      "Shared baseline line.",
      "Bring the 12-foot ladder for the west stair.",
    );
    const server = createVersionedNoteServer({ text: sharedText, version: 2 });
    upsertWalkthroughNotesMock.mockImplementation(server.walkthroughAction);

    // 1. Session A opens the walk with shared note at version 2.
    render(
      <WalkthroughNotesHarness notes={{ text: sharedText, version: 2 }} />,
    );

    // 2. Take Session A offline and append the wiring line.
    server.setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: "Append wiring line" }));

    const key = draftKey.drawer("walk-1");
    expect(readDraftBaseVersion(key)).toBe(2);
    expect(readDraft(key)).toContain("Confirm door wiring on the west wall.");

    await act(async () => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
      await Promise.resolve();
    });
    // Offline attempt failed, so local draft and base version remain intact.
    expect(readDraft(key)).toContain("Confirm door wiring on the west wall.");
    expect(readDraftBaseVersion(key)).toBe(2);

    // 3. Online Session B appends the ladder line and saves (version 2 -> 3).
    server.saveFromOtherSession(sessionBText);
    expect(server.getStored()).toMatchObject({
      text: sessionBText,
      version: 3,
    });

    // 4. Bring Session A back online and run reconnect draft resend.
    server.setOnline(true);
    await act(async () => {
      const sent = await resendDrafts("walk-1", {
        upsertWalkthroughNotes: upsertWalkthroughNotesMock,
        upsertNodeNotes: upsertNodeNotesMock,
        updateNode: updateNodeMock,
      });
      expect(sent).toBe(0);
    });

    // Reconnect sent base version 2; server refused and preserved Session B's edit!
    expect(upsertWalkthroughNotesMock).toHaveBeenLastCalledWith({
      walkthroughId: "walk-1",
      text: doc(
        "Shared baseline line.",
        "Confirm door wiring on the west wall.",
      ),
      expectedVersion: 2,
    });
    expect(server.getStored()).toMatchObject({
      text: sessionBText,
      version: 3,
    });

    // Local draft is NOT cleared on conflict.
    expect(readDraft(key)).toContain("Confirm door wiring on the west wall.");
    expect(readDraftBaseVersion(key)).toBe(2);

    // UI shows BOTH texts: newer saved note in conflict banner AND offline draft in editor.
    expect(screen.getByTestId("note-conflict-banner")).toBeTruthy();
    expect(screen.getByTestId("note-conflict-server-text").textContent).toContain(
      "Bring the 12-foot ladder for the west stair.",
    );
    expect(screen.getByTestId("editor-text").textContent).toContain(
      "Confirm door wiring on the west wall.",
    );

    // 5. User merges with "Keep both" -> saves combined note at version 4 and clears draft.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Keep both" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByTestId("note-conflict-banner")).toBeNull();
    expect(readDraft(key)).toBeNull();
    expect(readDraftBaseVersion(key)).toBeUndefined();

    const finalStored = server.getStored();
    expect(finalStored.version).toBe(4);
    const mergedPlain = extractNotePreviewText(finalStored.text);
    expect(mergedPlain).toContain("Shared baseline line.");
    expect(mergedPlain).toContain("Bring the 12-foot ladder for the west stair.");
    expect(mergedPlain).toContain("Confirm door wiring on the west wall.");
    // Shared baseline line should not be duplicated by merge.
    expect(mergedPlain.split("Shared baseline line.").length - 1).toBe(1);
  });

  it("counts a lost-reply reconnect retry as saved with no false conflict and advances version", async () => {
    vi.useFakeTimers();
    const sharedText = doc("Shared baseline line.");
    const server = createVersionedNoteServer({ text: sharedText, version: 2 });
    upsertWalkthroughNotesMock.mockImplementation(server.walkthroughAction);

    render(
      <WalkthroughNotesHarness notes={{ text: sharedText, version: 2 }} />,
    );

    // Server commits version 3, but the response drops before reaching Session A.
    server.dropNextReply();
    fireEvent.click(screen.getByRole("button", { name: "Append wiring line" }));

    await act(async () => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
      await Promise.resolve();
    });

    const key = draftKey.drawer("walk-1");
    expect(server.getStored().version).toBe(3);
    expect(readDraft(key)).toContain("Confirm door wiring on the west wall.");
    expect(readDraftBaseVersion(key)).toBe(2);

    // Reconnect resends the same draft with base version 2 -> matches stored v3 -> saved!
    await act(async () => {
      const sent = await resendDrafts("walk-1", {
        upsertWalkthroughNotes: upsertWalkthroughNotesMock,
        upsertNodeNotes: upsertNodeNotesMock,
        updateNode: updateNodeMock,
      });
      expect(sent).toBe(1);
    });

    expect(screen.queryByTestId("note-conflict-banner")).toBeNull();
    expect(readDraft(key)).toBeNull();
    expect(server.getStored().version).toBe(3);

    // Subsequent edit in Session A uses confirmed version 3 (not stale version 2).
    fireEvent.click(screen.getByRole("button", { name: "Append follow-up line" }));
    expect(readDraftBaseVersion(key)).toBe(3);

    await act(async () => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(upsertWalkthroughNotesMock).toHaveBeenLastCalledWith({
      walkthroughId: "walk-1",
      text: doc(
        "Shared baseline line.",
        "Confirm door wiring on the west wall.",
        "Follow-up offline edit.",
      ),
      expectedVersion: 3,
    });
    expect(server.getStored().version).toBe(4);
    expect(readDraft(key)).toBeNull();
  });

  it("allows discarding the offline draft explicitly to switch to the newer saved note", async () => {
    vi.useFakeTimers();
    const sharedText = doc("Shared baseline line.");
    const sessionBText = doc(
      "Shared baseline line.",
      "Bring the 12-foot ladder for the west stair.",
    );
    const server = createVersionedNoteServer({ text: sharedText, version: 2 });
    upsertWalkthroughNotesMock.mockImplementation(server.walkthroughAction);

    render(
      <WalkthroughNotesHarness notes={{ text: sharedText, version: 2 }} />,
    );

    server.setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: "Append wiring line" }));
    server.saveFromOtherSession(sessionBText);

    server.setOnline(true);
    await act(async () => {
      await resendDrafts("walk-1", {
        upsertWalkthroughNotes: upsertWalkthroughNotesMock,
        upsertNodeNotes: upsertNodeNotesMock,
        updateNode: updateNodeMock,
      });
    });

    expect(screen.getByTestId("note-conflict-banner")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Discard my draft" }));

    expect(screen.queryByTestId("note-conflict-banner")).toBeNull();
    expect(readDraft(draftKey.drawer("walk-1"))).toBeNull();
    expect(screen.getByTestId("editor-text").textContent).toContain(
      "Bring the 12-foot ladder for the west stair.",
    );
  });

  it("protects node notes from stale offline reconnect overwrites too", async () => {
    vi.useFakeTimers();
    const initialText = doc("Camera 1");
    const sessionBText = doc("Camera 1", "Verified PoE switch port 14.");
    const server = createVersionedNoteServer({ text: initialText, version: 1 });
    upsertNodeNotesMock.mockImplementation(server.nodeAction);

    render(
      <NodeNotesHarness notes={{ text: initialText, version: 1 }} />,
    );

    server.setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: "Edit node offline" }));

    await act(async () => {
      vi.advanceTimersByTime(POPUP_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
      await Promise.resolve();
    });

    server.saveFromOtherSession(sessionBText);
    server.setOnline(true);

    await act(async () => {
      await resendDrafts("walk-1", {
        upsertWalkthroughNotes: upsertWalkthroughNotesMock,
        upsertNodeNotes: upsertNodeNotesMock,
        updateNode: updateNodeMock,
      });
    });

    const nodeKey = draftKey.node("walk-1", "node-1", "notes");
    expect(server.getStored()).toMatchObject({
      text: sessionBText,
      version: 2,
    });
    expect(readDraft(nodeKey)).toContain("Offline mount height note.");
    expect(screen.getByTestId("note-conflict-banner")).toBeTruthy();
    expect(screen.getByTestId("note-conflict-server-text").textContent).toContain(
      "Verified PoE switch port 14.",
    );
    expect(screen.getByTestId("node-editor-text").textContent).toContain(
      "Offline mount height note.",
    );
  });

  it("supports Save my draft and keeps the local draft intact if resolution save fails offline", async () => {
    vi.useFakeTimers();
    const sharedText = doc("Shared baseline line.");
    const sessionBText = doc(
      "Shared baseline line.",
      "Bring the 12-foot ladder for the west stair.",
    );
    const server = createVersionedNoteServer({ text: sharedText, version: 2 });
    upsertWalkthroughNotesMock.mockImplementation(server.walkthroughAction);

    render(
      <WalkthroughNotesHarness notes={{ text: sharedText, version: 2 }} />,
    );

    server.setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: "Append wiring line" }));
    server.saveFromOtherSession(sessionBText);

    server.setOnline(true);
    await act(async () => {
      await resendDrafts("walk-1", {
        upsertWalkthroughNotes: upsertWalkthroughNotesMock,
        upsertNodeNotes: upsertNodeNotesMock,
        updateNode: updateNodeMock,
      });
    });

    const key = draftKey.drawer("walk-1");
    expect(screen.getByTestId("note-conflict-banner")).toBeTruthy();

    // Going offline again before clicking Save my draft must keep the draft and conflict.
    server.setOnline(false);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save my draft" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("note-conflict-error")).toBeTruthy();
    expect(readDraft(key)).toContain("Confirm door wiring on the west wall.");
    expect(server.getStored().version).toBe(3);

    // Once back online, Save my draft commits against version 3 -> version 4 and clears draft.
    server.setOnline(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save my draft" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByTestId("note-conflict-banner")).toBeNull();
    expect(readDraft(key)).toBeNull();
    expect(server.getStored()).toMatchObject({
      text: doc("Shared baseline line.", "Confirm door wiring on the west wall."),
      version: 4,
    });
  });

  it("advances queued draft baseVersion across overlapping online saves in one session", async () => {
    vi.useFakeTimers();
    let resolveFirst!: (value: UpsertWalkthroughNotesResult) => void;
    const firstPromise = new Promise<UpsertWalkthroughNotesResult>((resolve) => {
      resolveFirst = resolve;
    });
    upsertWalkthroughNotesMock
      .mockImplementationOnce(() => firstPromise)
      .mockResolvedValueOnce({
        ok: true,
        updatedAt: "2026-12-02T10:02:00Z",
        version: 4,
      });

    render(
      <WalkthroughNotesHarness
        notes={{ text: doc("Shared baseline line."), version: 2 }}
      />,
    );

    // Edit #1 starts saving with expectedVersion: 2.
    fireEvent.click(screen.getByRole("button", { name: "Append wiring line" }));
    await act(async () => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
    });

    // While edit #1 is still in flight, user types edit #2.
    fireEvent.click(screen.getByRole("button", { name: "Append follow-up line" }));
    await act(async () => {
      vi.advanceTimersByTime(GLOBAL_WORKSPACE_NOTES_DEBOUNCE_MS);
      await Promise.resolve();
    });

    expect(upsertWalkthroughNotesMock).toHaveBeenCalledTimes(1);
    expect(upsertWalkthroughNotesMock).toHaveBeenLastCalledWith({
      walkthroughId: "walk-1",
      text: doc("Shared baseline line.", "Confirm door wiring on the west wall."),
      expectedVersion: 2,
    });

    // Edit #1 finishes at version 3; queued edit #2 must now send expectedVersion: 3!
    await act(async () => {
      resolveFirst({
        ok: true,
        updatedAt: "2026-12-02T10:01:00Z",
        version: 3,
      });
      await firstPromise;
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(upsertWalkthroughNotesMock).toHaveBeenCalledTimes(2);
    expect(upsertWalkthroughNotesMock).toHaveBeenLastCalledWith({
      walkthroughId: "walk-1",
      text: doc(
        "Shared baseline line.",
        "Confirm door wiring on the west wall.",
        "Follow-up offline edit.",
      ),
      expectedVersion: 3,
    });
    expect(readDraft(draftKey.drawer("walk-1"))).toBeNull();
  });
});
