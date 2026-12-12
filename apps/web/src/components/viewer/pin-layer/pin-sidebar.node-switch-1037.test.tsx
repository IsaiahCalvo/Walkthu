// @vitest-environment jsdom
//
// #1037: the Node side panel now moves to the clicked Node in place. Nothing
// the panel held for the last Node may carry over to the next one: an audio
// range left open, or a note conflict's busy and error state.

import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";

vi.mock("./deferred-tiptap-editor", () => ({
  DeferredTipTapEditor: ({
    content,
    onChange,
  }: {
    content: string | null;
    onChange: (json: string) => void;
  }) => (
    <textarea
      aria-label="Type notes for this node…"
      value={content ?? ""}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
vi.mock("./media-carousel", () => ({
  MediaCarousel: () => null,
}));
vi.mock("./audio-carousel", () => ({
  AudioCarousel: () => null,
}));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true, version: 3 })),
}));
vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({
    ok: true,
    signedReadUrl: "/signed-media",
  })),
}));
vi.mock("@/lib/pin-media", () => ({
  uploadPinMedia: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/audio-actions", () => ({
  attachNodeAudioRangeAction: vi.fn(async () => ({ ok: true, rangeId: "range-1" })),
  deleteAudioRangeAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("./use-audio-range-history", () => ({
  showAudioRangeLocally: vi.fn(),
  useRecordAudioRangeHistory: () => vi.fn(),
}));

import { attachNodeAudioRangeAction } from "@/app/actions/audio-actions";
import {
  upsertNodeNotesAction,
  type UpsertNodeNotesResult,
} from "@/app/actions/node-actions";
import { PinSidebar, type PinSidebarProps } from "./pin-sidebar";
import { draftKey } from "./pin-draft-persistence";
import { resetNoteSyncState, setNoteConflict } from "./note-conflict-store";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import type { AudioRecordingRecord, NodeRecord } from "@/lib/walkthroughs";

const attachMock = vi.mocked(attachNodeAudioRangeAction);
const upsertMock = vi.mocked(upsertNodeNotesAction);

const WALK_ID = "walk-1037";

function makeNode(id: string, title: string): NodeRecord {
  return {
    id,
    floor_id: "floor-1",
    title,
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.5,
    updated_at: "2026-12-10T00:00:00Z",
  };
}

function doc(text: string): string {
  return JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
}

const nodeA = makeNode("node-a", "F1-C2");
const nodeB = makeNode("node-b", "F1-C3");

const activeRecording: AudioRecordingRecord = {
  id: "rec-1",
  duration_ms: null,
  storage_path: null,
  started_at: "2026-12-10T00:00:00Z",
  ended_at: null,
  paused_at: null,
  paused_duration_ms: 0,
};

function sidebar(node: NodeRecord, extra: Partial<PinSidebarProps> = {}): ReactElement {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: WALK_ID, isActive: true }}>
      <PinSidebar
        walkthroughId={WALK_ID}
        open
        node={node}
        notes={null}
        notesLoaded
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={vi.fn()}
        {...extra}
      />
    </ViewerActiveStateProvider>
  );
}

describe("Node side panel moving to another Node (#1037)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetNoteSyncState();
    attachMock.mockClear();
    upsertMock.mockReset();
    upsertMock.mockImplementation(async () => ({ ok: true, updatedAt: "now", version: 3 }));
    if (!document.getElementById("viewer-pin-sidebar-root")) {
      const root = document.createElement("div");
      root.id = "viewer-pin-sidebar-root";
      document.body.appendChild(root);
    }
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetNoteSyncState();
  });

  it("drops an unfinished audio range instead of saving it onto the next Node", async () => {
    const { rerender } = render(sidebar(nodeA, { activeRecording }));

    const toggle = await screen.findByTestId("audio-range-toggle");
    fireEvent.click(toggle);
    expect(screen.getByTestId("audio-range-toggle")).toHaveTextContent("End Audio Range");

    rerender(sidebar(nodeB, { activeRecording }));

    expect(screen.getByTestId("audio-range-toggle")).toHaveTextContent("Mark Audio Range");
    fireEvent.click(screen.getByTestId("audio-range-toggle"));
    expect(attachMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("audio-range-toggle"));
    await waitFor(() => expect(attachMock).toHaveBeenCalledTimes(1));
    expect(attachMock).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: nodeB.id, recordingId: activeRecording.id }),
    );
  });

  it("doesn't show the last Node's busy or error state on the next Node's conflict", async () => {
    const keyA = draftKey.node(WALK_ID, nodeA.id, "notes");
    const keyB = draftKey.node(WALK_ID, nodeB.id, "notes");
    for (const [key, text] of [
      [keyA, "server A"],
      [keyB, "server B"],
    ] as const) {
      setNoteConflict({
        key,
        serverText: doc(text),
        serverVersion: 4,
        serverUpdatedAt: "2026-12-10T00:00:00Z",
        draftText: doc(`draft ${text}`),
        reason: "Notes changed in another session.",
      });
    }

    let finishSaveA: (result: UpsertNodeNotesResult) => void = () => {};
    upsertMock.mockImplementation(({ nodeId }) =>
      nodeId === nodeA.id
        ? new Promise<UpsertNodeNotesResult>((resolve) => {
            finishSaveA = resolve;
          })
        : new Promise<UpsertNodeNotesResult>(() => {}),
    );

    const { rerender } = render(sidebar(nodeA));
    fireEvent.click(await screen.findByRole("button", { name: "Keep both" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled());

    rerender(sidebar(nodeB));

    const keepBothB = screen.getByRole("button", { name: "Keep both" });
    expect(keepBothB).toBeEnabled();
    fireEvent.click(keepBothB);
    await waitFor(() =>
      expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({ nodeId: nodeB.id })),
    );

    await act(async () => {
      finishSaveA({ ok: false, reason: "Refused for Node A" });
    });
    expect(screen.queryByTestId("note-conflict-error")).toBeNull();
  });

  it("keeps each Node's own conflict error when another Node's save fails later", async () => {
    // Its own walk: the note save queue is shared per note, and the test
    // above leaves Node B's save waiting.
    const walkId = "walk-1037-errors";
    const keyA = draftKey.node(walkId, nodeA.id, "notes");
    const keyB = draftKey.node(walkId, nodeB.id, "notes");
    for (const key of [keyA, keyB]) {
      setNoteConflict({
        key,
        serverText: doc("server"),
        serverVersion: 4,
        serverUpdatedAt: "2026-12-10T00:00:00Z",
        draftText: doc("draft"),
        reason: "Notes changed in another session.",
      });
    }

    let finishSaveA: (result: UpsertNodeNotesResult) => void = () => {};
    upsertMock.mockImplementation(async ({ nodeId }) => {
      if (nodeId === nodeB.id) return { ok: false, reason: "Refused for Node B" };
      return new Promise<UpsertNodeNotesResult>((resolve) => {
        finishSaveA = resolve;
      });
    });

    const { rerender } = render(sidebar(nodeA, { walkthroughId: walkId }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep both" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled());

    rerender(sidebar(nodeB, { walkthroughId: walkId }));
    fireEvent.click(screen.getByRole("button", { name: "Keep both" }));
    expect(await screen.findByTestId("note-conflict-error")).toHaveTextContent(
      "Refused for Node B",
    );

    await act(async () => {
      finishSaveA({ ok: false, reason: "Refused for Node A" });
    });
    expect(screen.getByTestId("note-conflict-error")).toHaveTextContent("Refused for Node B");

    rerender(sidebar(nodeA, { walkthroughId: walkId }));
    expect(screen.getByTestId("note-conflict-error")).toHaveTextContent("Refused for Node A");
  });
});
