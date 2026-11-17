// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
}));

import { draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import { draftTarget, resendDrafts } from "./draft-resend";

function actions() {
  return {
    upsertWalkthroughNotes: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
    upsertNodeNotes: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
    updateNode: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
  };
}

describe("drafts typed offline are sent again (KAL-684)", () => {
  afterEach(() => window.localStorage.clear());

  it("reads which field a draft key saves into", () => {
    expect(draftTarget("w1", draftKey.drawer("w1"))).toEqual({ kind: "walkthrough-notes" });
    expect(draftTarget("w1", draftKey.node("w1", "n1", "notes"))).toEqual({ kind: "node-notes", nodeId: "n1" });
    expect(draftTarget("w1", draftKey.node("w1", "n1", "title"))).toEqual({ kind: "node-title", nodeId: "n1" });
    expect(draftTarget("w1", draftKey.drawer("w2"))).toBeNull();
    expect(draftTarget("w1", "walkthrough:w1:something-else")).toBeNull();
    // A Node placed offline has no saved id yet (KAL-687).
    expect(draftTarget("w1", draftKey.node("w1", "optimistic-abc", "title"))).toBeNull();
  });

  it("sends each draft of the walkthrough and clears it once saved", async () => {
    writeDraft(draftKey.drawer("w1"), "walk notes");
    writeDraft(draftKey.node("w1", "n1", "notes"), "node notes");
    writeDraft(draftKey.node("w1", "n1", "title"), "  Camera 1  ");
    writeDraft(draftKey.drawer("w2"), "other walk");
    const a = actions();

    expect(await resendDrafts("w1", a)).toBe(3);
    expect(a.upsertWalkthroughNotes).toHaveBeenCalledWith({ walkthroughId: "w1", text: "walk notes" });
    expect(a.upsertNodeNotes).toHaveBeenCalledWith({ nodeId: "n1", text: "node notes" });
    expect(a.updateNode).toHaveBeenCalledWith({ nodeId: "n1", title: "Camera 1" });
    expect(readDraft(draftKey.drawer("w1"))).toBeNull();
    expect(readDraft(draftKey.node("w1", "n1", "notes"))).toBeNull();
    expect(readDraft(draftKey.node("w1", "n1", "title"))).toBeNull();
    expect(readDraft(draftKey.drawer("w2"))).toBe("other walk");
  });

  it("keeps every draft while still offline", async () => {
    writeDraft(draftKey.drawer("w1"), "walk notes");
    writeDraft(draftKey.node("w1", "n1", "notes"), "node notes");
    const a = actions();
    a.upsertWalkthroughNotes.mockRejectedValue(new Error("Failed to fetch"));
    a.upsertNodeNotes.mockRejectedValue(new Error("Failed to fetch"));

    expect(await resendDrafts("w1", a)).toBe(0);
    expect(readDraft(draftKey.drawer("w1"))).toBe("walk notes");
    expect(readDraft(draftKey.node("w1", "n1", "notes"))).toBe("node notes");
  });

  it("a refused note stays on the device; a refused title is cleared", async () => {
    writeDraft(draftKey.node("w1", "gone", "notes"), "words");
    writeDraft(draftKey.node("w1", "gone", "title"), "Camera 2");
    const a = actions();
    a.upsertNodeNotes.mockResolvedValue({ ok: false, reason: "Node not found." });
    a.updateNode.mockResolvedValue({ ok: false, reason: "Node not found." });

    await resendDrafts("w1", a);
    expect(readDraft(draftKey.node("w1", "gone", "notes"))).toBe("words");
    expect(readDraft(draftKey.node("w1", "gone", "title"))).toBeNull();
  });
});
