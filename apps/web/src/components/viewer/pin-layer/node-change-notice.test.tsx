// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const outbox = vi.hoisted(() => ({
  saveNodeChange: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
  deleteNodeKeepingOffline: vi.fn(async () => ({ ok: true })),
}));
vi.mock("./node-change-outbox", () => outbox);
const actions = vi.hoisted(() => ({
  restoreNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
  upsertWalkthroughNotesAction: vi.fn(),
}));
vi.mock("@/app/actions/node-actions", () => actions);

import { NodeChangeNotice } from "./node-change-notice";
import { announceNodeChangeRefused } from "./node-change-refusals";
import { draftKey, writeDraft } from "./pin-draft-persistence";

const dispatch = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => cleanup());

function announce(event: Parameters<typeof announceNodeChangeRefused>[0]) {
  act(() => announceNodeChangeRefused(event));
}

// #610: a refused offline Node change put nothing right and said nothing.
describe("NodeChangeNotice", () => {
  it("shows the newer spot from another device and offers to use this move", () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({
      walkthroughId: "w1",
      change: { nodeId: "n1", fields: { xPct: 0.2, yPct: 0.3 } },
      reason: "This Node was moved on another device, so your move wasn't saved.",
      refusal: { movedTo: { pageIndex: 0, xPct: 0.8, yPct: 0.9, floorId: "f1" } },
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_POSITION_OPTIMISTIC", pinId: "n1", xPct: 0.8, yPct: 0.9 });
    expect(screen.getByTestId("node-change-notice").textContent).toContain(
      "This Node was moved on another device, so your move wasn't saved.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Use my move" }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_POSITION_OPTIMISTIC", pinId: "n1", xPct: 0.2, yPct: 0.3 });
    expect(outbox.saveNodeChange).toHaveBeenCalledWith("w1", "n1", { xPct: 0.2, yPct: 0.3 });
    // It fades out as a row of the toast stack: leaving, then gone.
    const leaving = screen.queryByTestId("node-change-notice");
    expect(leaving === null || leaving.hasAttribute("data-leaving")).toBe(true);
  });

  it("brings back a Node whose delete was refused and offers to delete it anyway", async () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({
      walkthroughId: "w1",
      change: { nodeId: "n1", fields: {}, deleted: true },
      reason: "This Node changed after you deleted it offline, so it was kept.",
      refusal: { changedSince: true },
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_RESTORED", nodeId: "n1" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete anyway" }));
    });
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_DELETED", nodeId: "n1" });
    expect(outbox.deleteNodeKeepingOffline).toHaveBeenCalledWith("w1", "n1");
  });

  it("takes a Node off screen when it was deleted on another device", () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({ walkthroughId: "w1", change: { nodeId: "n1", fields: { xPct: 0.2, yPct: 0.3 } }, reason: "Node not found." });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "n1" });
    expect(screen.getByTestId("node-change-notice").textContent).toContain(
      "This Node was deleted on another device, so your change wasn't saved.",
    );
  });

  it("shows the Tag someone else gave the Node and offers to use mine", () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({
      walkthroughId: "w1",
      change: { nodeId: "n1", fields: { title: "Mine" } },
      reason: "This Node's Tag was changed on another device, so yours wasn't saved.",
      refusal: { renamedTo: "Theirs" },
    });
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_TITLE_OPTIMISTIC", pinId: "n1", title: "Theirs" });
    fireEvent.click(screen.getByRole("button", { name: "Use my Tag" }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_TITLE_OPTIMISTIC", pinId: "n1", title: "Mine" });
    expect(outbox.saveNodeChange).toHaveBeenCalledWith("w1", "n1", { title: "Mine" });
  });

  it("brings a Node back for the note typed on it, which is then sent", async () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} isShown={(id) => id === "n1"} />);
    writeDraft(draftKey.node("w1", "n1", "notes"), "Door is locked");
    const refused = { reason: "Node not found.", refusal: { note: true as const } };
    // A note left on a Node that went long ago says nothing.
    announce({ walkthroughId: "w1", change: { nodeId: "old", fields: {} }, ...refused });
    expect(dispatch).not.toHaveBeenCalled();
    announce({ walkthroughId: "w1", change: { nodeId: "n1", fields: {} }, ...refused });
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_DELETED", nodeId: "n1" });
    expect(screen.getByTestId("node-change-notice").textContent).toContain("so your note wasn't saved.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Bring it back" }));
    });
    expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_RESTORED", nodeId: "n1" });
    expect(actions.upsertNodeNotesAction).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "n1", text: "Door is locked" }));
  });

  it("says so when Undo of a delete couldn't bring the Node back", () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({ walkthroughId: "w1", change: { nodeId: "n1", fields: {} }, reason: "Restore failed.", refusal: { restore: true } });

    expect(dispatch).toHaveBeenCalledWith({ type: "NODE_DELETED", nodeId: "n1" });
    expect(screen.getByTestId("node-change-notice").textContent).toContain(
      "Undo couldn't bring the Node back. Restore failed.",
    );
  });

  it("stays quiet for a delete of a Node already gone, and for other walkthroughs", () => {
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />);
    announce({ walkthroughId: "w1", change: { nodeId: "n1", fields: {}, deleted: true }, reason: "Node not found." });
    announce({ walkthroughId: "w2", change: { nodeId: "n2", fields: { xPct: 0.1, yPct: 0.1 } }, reason: "Node not found." });

    expect(screen.queryByTestId("node-change-notice")).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });
});

// Codex on PR 608: inside the zoomed page the notice followed the page's
// transform and landed below the visible plan, out of a pointer's reach.
describe("NodeChangeNotice placement", () => {
  it("sits on the body, outside the zoomed page that holds the pin layer", () => {
    const page = document.createElement("div");
    page.style.transform = "scale(2)";
    document.body.append(page);
    render(<NodeChangeNotice walkthroughId="w1" dispatch={dispatch} />, { container: page });
    announce({
      walkthroughId: "w1",
      change: { nodeId: "n1", fields: { xPct: 0.2, yPct: 0.3 } },
      reason: "This Node was moved on another device, so your move wasn't saved.",
      refusal: { movedTo: { pageIndex: 0, xPct: 0.8, yPct: 0.9, floorId: "f1" } },
    });

    const notice = screen.getByTestId("node-change-notice");
    expect(page.contains(notice)).toBe(false);
    // A row of the one toast stack, which sits on the body (M8).
    expect(notice.closest("[data-toast-stack]")?.parentElement).toBe(document.body);
    page.remove();
  });
});
