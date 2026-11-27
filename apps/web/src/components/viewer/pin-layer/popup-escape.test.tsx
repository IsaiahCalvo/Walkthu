// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

describe("Popup Escape dismissal (#437)", () => {
  it("dispatches POPUPS_ALL_CLOSED with keepSelected on Escape and prevents window tool fallback", () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const windowListener = vi.fn<(e: KeyboardEvent) => void>();
    window.addEventListener("keydown", windowListener);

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

    expect(screen.getByTestId("pin-popup")).toBeTruthy();

    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(dispatch).toHaveBeenCalledWith({
      type: "POPUPS_ALL_CLOSED",
      keepSelected: true,
    });
    expect(windowListener).toHaveBeenCalledTimes(1);
    expect(windowListener.mock.calls[0]?.[0].defaultPrevented).toBe(true);

    window.removeEventListener("keydown", windowListener);
  });

  it("defers to an open menu inside the popup before closing the card", () => {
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

    const popup = screen.getByTestId("pin-popup");
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    popup.appendChild(menu);

    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "POPUPS_ALL_CLOSED" }),
    );
  });
});
