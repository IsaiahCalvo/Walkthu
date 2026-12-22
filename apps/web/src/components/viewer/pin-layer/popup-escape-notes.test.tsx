// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Popup } from "./popup";
import type { PinLayerAction } from "./pin-state";

vi.mock("./use-popup-floating-position", () => ({
  usePopupFloatingPosition: () => ({
    context: {},
    floatingStyles: {},
    portalRoot: document.body,
    popupScale: 1,
    setArrowElement: () => {},
    setFloatingRef: () => {},
    transformOrigin: "center top",
  }),
}));

vi.mock("@floating-ui/react", () => ({
  FloatingPortal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  FloatingArrow: () => null,
}));

vi.mock("./use-popup-media-upload", () => ({
  usePopupMediaUpload: () => ({
    fileInputRef: { current: null },
    onFilesSelected: () => {},
    openGlobalMediaLinkPanel: () => {},
    onRetryMediaUpload: () => {},
    onDismissMediaUpload: () => {},
  }),
}));

vi.mock("./use-popup-audio-upload", () => ({
  usePopupAudioUpload: () => ({
    audioAccept: "audio/*",
    audioCarouselRecording: null,
    audioError: null,
    audioFileInputRef: { current: null },
    audioRecording: false,
    audioUploading: false,
    clearPendingAudioPreview: () => {},
    clearUploadedPendingAudioPreview: () => {},
    handleAudioFilePicked: () => {},
    pendingAudioPreview: null,
    startRecording: () => {},
    stopRecording: () => {},
  }),
}));

vi.mock("./use-popup-notes", () => ({
  usePopupNotes: () => ({
    content: "",
    focusRequestId: 0,
    handleNotesChange: () => {},
    hasExistingNotes: false,
    requestFocus: () => {},
  }),
}));

// The real notes editor, mounted at once (the deferred wrapper loads it in a later tick).
vi.mock("./deferred-tiptap-editor", async () => {
  const real = await import("./tiptap-editor");
  return { DeferredTipTapEditor: real.TipTapEditor };
});

vi.mock("./node-type-picker", () => ({
  NodeTypePicker: () => null,
}));

afterEach(() => {
  cleanup();
});

const sampleNode = {
  id: "node-2",
  floor_id: "floor-1",
  title: "Node 2",
  pageIndex: 0,
  xPct: 0.4,
  yPct: 0.5,
  updated_at: "2026-11-27T00:00:00.000Z",
  nodeTypeId: null,
  created_during_recording_id: null,
};

describe("Popup Escape from the notes editor (#717)", () => {
  it("closes the card when Escape is pressed while typing in the notes editor (#717)", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();

    render(
      <Popup
        walkthroughId="walk-1"
        node={sampleNode}
        pinElement={document.createElement("button")}
        freshFocus={false}
        dispatch={dispatch}
        notes={null}
        nodeMedia={[]}
        nodeAudio={[]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add notes" }));
    const editor = await waitFor(() => {
      const found = screen.getByTestId("pin-popup").querySelector<HTMLElement>("[contenteditable='true']");
      if (!found) throw new Error("notes editor not mounted yet");
      return found;
    }, { timeout: 30000 });
    // A screen reader says what the box is for (#697).
    expect(editor.getAttribute("aria-label")).toBe("Node notes");
    editor.focus();

    // keyCode 27 as a browser sends it: ProseMirror calls preventDefault on that Escape.
    const escape = fireEvent.keyDown(editor, { key: "Escape", keyCode: 27 });
    expect(escape).toBe(false);

    expect(dispatch).toHaveBeenCalledWith({
      type: "POPUPS_ALL_CLOSED",
      keepSelected: true,
    });
  }, 40000);

  it("leaves Escape to a field inside the notes that handled it", async () => {
    const { escapeAlreadyHandled } = await import("./editor-escape");
    const input = document.createElement("input");
    document.body.appendChild(input);
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    Object.defineProperty(event, "target", { value: input });
    event.preventDefault();
    expect(escapeAlreadyHandled(event)).toBe(true);
    input.remove();
  });
});
