// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";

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


// Cursor's Node side panel hunt: Escape left the panel open (#615), and
// Expand menu left focus on the page (#616).
describe("Node side panel keyboard", () => {
  beforeEach(() => {
    if (!document.getElementById("viewer-pin-sidebar-root")) {
      const root = document.createElement("div");
      root.id = "viewer-pin-sidebar-root";
      document.body.appendChild(root);
    }
  });
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.focusRing;
    document.querySelectorAll("[data-test-popup]").forEach((el) => el.remove());
  });

  async function renderOpen(dispatch = vi.fn()) {
    render(
      <PinSidebar
        walkthroughId="w1"
        open={true}
        node={mockNode}
        notes={null}
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={dispatch}
      />,
    );
    await screen.findByTestId("sidebar-title");
    return dispatch;
  }

  it("gives media and close buttons room on touch and puts the focus ring around Tag", async () => {
    await renderOpen();
    const close = screen.getByRole("button", { name: "Close sidebar" });
    expect(close.classList).toContain("pointer-coarse:h-11");
    expect(close.classList).toContain("pointer-coarse:w-11");
    for (const name of ["Add photo or video", "Add audio"]) {
      expect(screen.getByRole("button", { name }).classList).toContain("pointer-coarse:min-h-11");
    }
    expect(screen.getByRole("textbox", { name: "Tag" }).parentElement?.classList)
      .toContain("focus-within:ring-2");
  });

  it("lets the notes section grow with the panel and scrolls the body as needed", async () => {
    await renderOpen();
    const section = screen.getByRole("heading", { name: "NOTES" }).closest("section");
    expect(section?.classList).toContain("flex-1");
    expect(section?.parentElement?.classList).toContain("overflow-y-auto");
    expect(section?.lastElementChild?.classList).toContain("flex-1");
  });

  it("closes on Escape, back to the Node's pop-up", async () => {
    const dispatch = await renderOpen();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(dispatch).toHaveBeenNthCalledWith(1, { type: "SIDEBAR_CLOSED" });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: "POPUP_OPENED", pinId: mockNode.id });
  });

  it("handles Escape as soon as the sidebar receives focus", async () => {
    const dispatch = vi.fn();
    const root = document.getElementById("viewer-pin-sidebar-root");
    if (!root) throw new Error("Missing sidebar portal");
    // The portal can be visible before React flushes passive effects.
    const observer = new MutationObserver(() => {
      const panel = screen.queryByTestId("pin-sidebar");
      const active = document.activeElement;
      if (!active || !panel?.contains(active)) return;
      observer.disconnect();
      fireEvent.keyDown(active, { key: "Escape" });
    });
    observer.observe(root, { childList: true, subtree: true });
    try {
      await renderOpen(dispatch);
      expect(dispatch).toHaveBeenNthCalledWith(1, { type: "SIDEBAR_CLOSED" });
      expect(dispatch).toHaveBeenNthCalledWith(2, { type: "POPUP_OPENED", pinId: mockNode.id });
    } finally {
      observer.disconnect();
    }
  });

  it("leaves Escape to a menu open inside the panel", async () => {
    const dispatch = await renderOpen();
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    screen.getByTestId("pin-sidebar").appendChild(menu);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(dispatch).not.toHaveBeenCalledWith({ type: "SIDEBAR_CLOSED" });
  });

  it("moves focus to the Tag field when opened from the keyboard", async () => {
    document.documentElement.dataset.focusRing = "keyboard";
    await renderOpen();

    expect(document.activeElement).toBe(screen.getByTestId("sidebar-title"));
  });

  it("moves focus to the panel itself after a press, so no keyboard pops up", async () => {
    document.documentElement.dataset.focusRing = "pointer";
    await renderOpen();

    expect(document.activeElement).toBe(screen.getByTestId("pin-sidebar"));
  });

  it("gives focus back to Expand menu on the pop-up when it closes", async () => {
    document.documentElement.dataset.focusRing = "keyboard";
    await renderOpen();
    // The pop-up the close opens again, with its Expand menu.
    const popup = document.createElement("div");
    popup.setAttribute("data-testid", "pin-popup");
    popup.setAttribute("data-test-popup", "");
    popup.dataset.pinId = mockNode.id;
    const expand = document.createElement("button");
    expand.setAttribute("data-testid", "popup-expand");
    popup.appendChild(expand);
    document.body.appendChild(popup);

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(expand));
  });
});
