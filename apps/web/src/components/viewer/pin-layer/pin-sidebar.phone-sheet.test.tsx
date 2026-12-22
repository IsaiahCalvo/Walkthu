// @vitest-environment jsdom
//
// KAL-945 review 2 finding 6: on a phone the Node panel is the shared bottom
// sheet (PhoneSheet expandable), as Survey's marker sheet: modal, two
// heights, a "Close" cross, and Back and Escape close it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";

vi.mock("./deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null }));
vi.mock("./media-carousel", () => ({ MediaCarousel: () => null }));
vi.mock("./audio-carousel", () => ({ AudioCarousel: () => null }));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({ ok: true, signedReadUrl: "/signed-media" })),
}));
vi.mock("@/lib/pin-media", () => ({ uploadPinMedia: vi.fn(async () => ({ ok: true })) }));

import { PinSidebar } from "./pin-sidebar";
import type { NodeRecord } from "@/lib/walkthroughs";

const node: NodeRecord = {
  id: "node-abc",
  floor_id: "floor-1",
  title: "C-1-01",
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-04-29T00:00:00Z",
};

function setPhone() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-device-width: 599px") || query === "(max-width: 775px)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

beforeEach(() => {
  setPhone();
  if (!document.getElementById("viewer-pin-sidebar-root")) {
    const root = document.createElement("div");
    root.id = "viewer-pin-sidebar-root";
    document.body.appendChild(root);
  }
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
});

describe("the Node panel on a phone is the shared bottom sheet", () => {
  it("is a modal sheet with Survey's two heights and a Close cross, and Close closes it", async () => {
    const dispatch = vi.fn();
    render(<PinSidebar walkthroughId="w1" open node={node} notes={null} nodeMedia={[]} nodeAudio={[]} dispatch={dispatch} />);
    const sheet = await screen.findByTestId("pin-sidebar");
    expect(sheet.getAttribute("role")).toBe("dialog");
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(sheet.getAttribute("data-detent")).toBe("standard");
    expect(sheet.classList.contains("phone-sheet")).toBe(true);
    // The Tag is the sheet's title.
    expect((screen.getByLabelText("Tag") as HTMLInputElement).value).toBe("C-1-01");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SIDEBAR_CLOSED" });
    // Back to the plan, not to the small card over the Nodes under it (#1089).
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "POPUP_OPENED" }));
  });

  it("closes on the back gesture before the walk is left", async () => {
    const dispatch = vi.fn();
    render(<PinSidebar walkthroughId="w1" open node={node} notes={null} nodeMedia={[]} nodeAudio={[]} dispatch={dispatch} />);
    await screen.findByTestId("pin-sidebar");
    // Back only once the sheet's own history entry is on top; a back taken
    // before that pops the page under it and nothing is asked to close.
    await waitFor(() =>
      expect((window.history.state as Record<string, unknown> | null)?.walkthruBackLayer).toBeTruthy(),
    );
    // The browser's popstate lands on its own clock; wait for it, not a fixed time.
    await act(async () => {
      window.history.back();
    });
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: "SIDEBAR_CLOSED" }), { timeout: 3000 });
  });
});
