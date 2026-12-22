// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
}));

import { LOCAL_ROWS_ADDED_EVENT } from "@/lib/local-rows";
import { draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import { resendStuckNotes } from "./draft-resend";

const actions = () => ({
  upsertWalkthroughNotes: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
  upsertNodeNotes: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
  updateNode: vi.fn().mockResolvedValue({ ok: true, updatedAt: "now" }),
});

// #1002: a note whose save failed while the browser stayed online waited until
// the next reload, because the "online" event never came.
describe("notes left by a failed save while online", () => {
  afterEach(() => window.localStorage.clear());

  it("go up at the second look, not while they are still being typed", async () => {
    const key = draftKey.node("w1", "n1", "notes");
    const a = actions();
    writeDraft(key, "Door is");
    expect(await resendStuckNotes("w1", a)).toBe(0);
    writeDraft(key, "Door is locked");
    expect(await resendStuckNotes("w1", a)).toBe(0);
    expect(a.upsertNodeNotes).not.toHaveBeenCalled();
    expect(await resendStuckNotes("w1", a)).toBe(1);
    expect(a.upsertNodeNotes).toHaveBeenCalledTimes(1);
    expect(a.upsertNodeNotes.mock.calls[0]![0]).toMatchObject({ nodeId: "n1", text: "Door is locked" });
    expect(readDraft(key)).toBeNull();
  });

  it("leaves a half typed title alone, and asks once about a refused note", async () => {
    writeDraft(draftKey.node("w2", "n1", "title"), "Cam");
    writeDraft(draftKey.node("w2", "gone", "notes"), "words");
    const a = actions();
    a.upsertNodeNotes.mockResolvedValue({ ok: false, reason: "Node not found." });
    for (let i = 0; i < 4; i += 1) await resendStuckNotes("w2", a);
    expect(a.updateNode).not.toHaveBeenCalled();
    expect(a.upsertNodeNotes).toHaveBeenCalledTimes(1);
    expect(readDraft(draftKey.node("w2", "gone", "notes"))).toBe("words");
  });

  it("tells the sync status when the first letter is kept, not on every one", () => {
    const heard = vi.fn();
    window.addEventListener(LOCAL_ROWS_ADDED_EVENT, heard);
    writeDraft(draftKey.drawer("w3"), "a");
    writeDraft(draftKey.drawer("w3"), "ab");
    window.removeEventListener(LOCAL_ROWS_ADDED_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
