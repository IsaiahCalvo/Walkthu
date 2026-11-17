// @vitest-environment jsdom
//
// 03.5-01 NEW component test for D-24:
// "× on sidebar header dispatches SIDEBAR_CLOSED + POPUP_OPENED in order"
//
// Per RESEARCH §G.6 the contract is "× on the rendered sidebar header
// dispatches both actions in order" — a manual-dispatch unit test of the
// onClick handler in isolation tests the wrong contract; this MUST render
// the real <PinSidebar /> via React Testing Library.
//
// We mock TipTapEditor and the carousels so the test exercises only the
// header — the editor + carousels are out of scope for D-24.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";

// --- Mocks (registered before importing the component under test) ----------
// TipTap pulls in ProseMirror DOM ops that are expensive to set up in jsdom
// and not relevant to the D-24 contract. Replace with a plain stub.
vi.mock("./deferred-tiptap-editor", () => ({
  DeferredTipTapEditor: () => null,
}));
vi.mock("./media-carousel", () => ({
  MediaCarousel: () => null,
}));
vi.mock("./audio-carousel", () => ({
  AudioCarousel: () => null,
}));
// Server actions get called from inside the component; stub them.
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true })),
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

import { PinSidebar } from "./pin-sidebar";
import type { NodeRecord } from "@/lib/walkthroughs";

const mockNode: NodeRecord = {
  id: "node-abc",
  floor_id: "floor-1",
  title: "Test node",
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-04-29T00:00:00Z",
};

describe("PinSidebar — D-24: × dispatches SIDEBAR_CLOSED + POPUP_OPENED in order", () => {
  beforeEach(() => {
    // 03.5-09 polish: PinSidebar portals to #viewer-pin-sidebar-root (a sibling
    // of the canvas viewport in production). Inject one into the test DOM so
    // the portal mounts; without it createPortal returns null and the sidebar
    // never renders.
    if (!document.getElementById("viewer-pin-sidebar-root")) {
      const root = document.createElement("div");
      root.id = "viewer-pin-sidebar-root";
      document.body.appendChild(root);
    }
  });

  afterEach(() => {
    cleanup();
  });

  it("clicks the × close button → dispatches SIDEBAR_CLOSED then POPUP_OPENED", async () => {
    const dispatchSpy = vi.fn();

    render(
      <PinSidebar
        walkthroughId="w1"
        open={true}
        node={mockNode}
        notes={null}
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={dispatchSpy}
      />,
    );

    const closeBtn = await screen.findByLabelText("Close sidebar");
    fireEvent.click(closeBtn);

    // D-24 contract: dispatch pair in order — SIDEBAR_CLOSED first, then
    // POPUP_OPENED for the same node so the user lands on the compact popup.
    expect(dispatchSpy).toHaveBeenCalledTimes(2);
    expect(dispatchSpy).toHaveBeenNthCalledWith(1, { type: "SIDEBAR_CLOSED" });
    expect(dispatchSpy).toHaveBeenNthCalledWith(2, {
      type: "POPUP_OPENED",
      pinId: mockNode.id,
    });
  });
});
