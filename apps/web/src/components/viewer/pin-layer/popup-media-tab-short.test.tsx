// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./media-carousel", () => ({ MediaCarousel: () => <div data-testid="media-carousel" /> }));

import { PopupAudioTabPanel, PopupMediaTabPanel } from "./popup-tab-panels";

// KAL-966: in Walkthru's phone app a short Node pop-up drew the photo over
// Upload and Link. jsdom has no layout, so this pins the two rules that
// keep it apart: the photo is centred only while it fits, and the tab
// scrolls when it doesn't.
describe("Node pop-up Media tab in a short pop-up", () => {
  afterEach(cleanup);

  it("never centres the photo up over Upload and Link, and scrolls instead", () => {
    render(
      <PopupMediaTabPanel
        fileInputRef={createRef<HTMLInputElement>()}
        nodeMedia={[]}
        onDismissMediaUpload={() => {}}
        onGlobalMediaLinkPanel={() => {}}
        onMediaDeleted={() => {}}
        onOpenLightbox={() => {}}
        onRetryMediaUpload={() => {}}
        pendingMediaUploads={[]}
      />,
    );
    const section = screen.getByRole("tabpanel");
    expect(section.className).toContain("overflow-y-auto");
    expect(section.className).not.toContain("overflow-hidden");
    const slot = screen.getByTestId("popup-media-slot");
    expect(slot.className).toContain("items-center-safe");
    expect(slot.className.split(/\s+/)).not.toContain("items-center");
    // The carousel pulls itself up 10px; the slot gives that back.
    expect(slot.className).toContain("pt-[10px]");
    expect(slot.contains(screen.getByTestId("media-carousel"))).toBe(true);
    expect(screen.getByRole("button", { name: "Upload" })).toBeTruthy();
  });
});

describe("Node pop-up Audio tab in a short pop-up (KAL-1018)", () => {
  afterEach(cleanup);

  it("scrolls to Play instead of cutting it off", () => {
    const props = {
      activeRecording: null,
      audioCarouselRecording: undefined,
      audioError: null,
      audioFileInputRef: createRef<HTMLInputElement>(),
      audioRanges: [],
      audioRecording: false,
      audioUploading: false,
      clearPendingAudioPreview: () => {},
      hasAudio: false,
      latestCompletedRecording: null,
      nodeAudio: [],
      nodeId: "node-1",
      onAudioDeleted: () => {},
      pendingAudioPreview: null,
      startRecording: () => {},
      stopRecording: () => {},
    } satisfies ComponentProps<typeof PopupAudioTabPanel>;
    render(<PopupAudioTabPanel {...props} />);
    const classes = screen.getByRole("tabpanel").className.split(/\s+/);
    expect(classes).toContain("overflow-y-auto");
    expect(classes).not.toContain("overflow-hidden");
  });
});
