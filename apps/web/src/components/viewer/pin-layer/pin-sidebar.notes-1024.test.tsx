// @vitest-environment jsdom
//
// #1024: the Node side panel's Notes box opened empty for a Node whose note
// was written in the pop-up this session, and the first keystroke there saved
// over the note. The panel must show the same note the pop-up shows, and a
// save waiting when the panel moves to another Node must still go out.

import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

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

import { upsertNodeNotesAction } from "@/app/actions/node-actions";
import { PinSidebar } from "./pin-sidebar";
import type { NodeRecord } from "@/lib/walkthroughs";

const upsertMock = vi.mocked(upsertNodeNotesAction);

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

describe("Node side panel notes (#1024)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    upsertMock.mockClear();
    if (!document.getElementById("viewer-pin-sidebar-root")) {
      const root = document.createElement("div");
      root.id = "viewer-pin-sidebar-root";
      document.body.appendChild(root);
    }
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("shows the note typed in the pop-up this session, not an empty box", async () => {
    const note = doc("Chain-1210-F note C2: bracket loose");
    render(
      <PinSidebar
        walkthroughId="walk-1024"
        open
        node={nodeA}
        notes={null}
        recentNoteText={note}
        notesLoaded
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={vi.fn()}
      />,
    );

    const editor = await screen.findByLabelText("Type notes for this node…");
    expect(editor).toHaveValue(note);
  });

  it("prefers the in-session note over the stale saved one", async () => {
    const stale = doc("old note");
    const fresh = doc("newer note from the pop-up");
    render(
      <PinSidebar
        walkthroughId="walk-1024"
        open
        node={nodeA}
        notes={{
          id: "note-a",
          node_id: nodeA.id,
          floor_id: null,
          walkthrough_id: "walk-1024",
          input_kind: "text",
          text: stale,
          version: 1,
          updated_at: "2026-12-10T00:00:00Z",
        }}
        recentNoteText={fresh}
        notesLoaded
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={vi.fn()}
      />,
    );

    expect(await screen.findByLabelText("Type notes for this node…")).toHaveValue(fresh);
  });

  it("shows the next Node's note when the panel moves, and still sends the last Node's waiting save", async () => {
    const dispatch = vi.fn();
    const noteA = doc("note A");
    const noteB = doc("note B");
    const { rerender } = render(
      <PinSidebar
        walkthroughId="walk-1024"
        open
        node={nodeA}
        notes={null}
        recentNoteText={noteA}
        notesLoaded
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={dispatch}
      />,
    );

    const editor = await screen.findByLabelText("Type notes for this node…");
    const edited = doc("note A, more");
    fireEvent.change(editor, { target: { value: edited } });
    expect(upsertMock).not.toHaveBeenCalled();

    rerender(
      <PinSidebar
        walkthroughId="walk-1024"
        open
        node={nodeB}
        notes={null}
        recentNoteText={noteB}
        notesLoaded
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={dispatch}
      />,
    );

    expect(screen.getByLabelText("Type notes for this node…")).toHaveValue(noteB);
    await waitFor(() => {
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({ nodeId: nodeA.id, text: edited }),
      );
    });
    expect(upsertMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: nodeB.id }),
    );
  });
});
