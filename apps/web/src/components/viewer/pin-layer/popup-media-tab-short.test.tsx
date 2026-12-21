// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./media-carousel", () => ({ MediaCarousel: () => <div data-testid="media-carousel" /> }));

import { PopupMediaTabPanel } from "./popup-tab-panels";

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
