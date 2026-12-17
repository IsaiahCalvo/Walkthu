import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => { store.set(key, value); },
  },
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/releaseChannel", () => ({ isMobileFeatureOn: () => false }));

import { applyQueuedEdits, enqueueTemplateEdit, mergeQueuedEdit, queueHolds, readQueue, replayTemplateEdits, withoutName, type TemplateView } from "./templateOutbox";

beforeEach(() => store.clear());

const rows: TemplateView[] = [{
  id: "t1", name: "Office", description: null, ownerId: "me",
  categories: [{ id: "a", name: "Camera", color: "#000000" }, { id: "b", name: "Door", color: null }],
}];

describe("template edits made offline", () => {
  it("merges edits to the same thing, so only the last is sent", () => {
    let queue = mergeQueuedEdit([], { kind: "category", id: "a", templateId: "t1", patch: { color: "#dc2626" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "a", templateId: "t1", patch: { name: "Cam" } });
    queue = mergeQueuedEdit(queue, { kind: "order", templateId: "t1", ids: ["a", "b"] });
    queue = mergeQueuedEdit(queue, { kind: "order", templateId: "t1", ids: ["b", "a"] });
    queue = mergeQueuedEdit(queue, { kind: "template", id: "t1", name: "Shop" });
    queue = mergeQueuedEdit(queue, { kind: "template", id: "t1", description: "Floors" });
    expect(queue).toEqual([
      { kind: "category", id: "a", templateId: "t1", patch: { color: "#dc2626", name: "Cam" } },
      { kind: "order", templateId: "t1", ids: ["b", "a"] },
      { kind: "template", id: "t1", name: "Shop", description: "Floors" },
    ]);
    expect(queueHolds(queue, { kind: "category", id: "a", templateId: "t1", patch: {} })).toBe(true);
    expect(queueHolds(queue, { kind: "category", id: "b", templateId: "t1", patch: {} })).toBe(false);
  });

  it("moves a merged edit to the end, so a name freed earlier goes first (KAL-945)", () => {
    // Offline: X's ring, then Y "Door" to "Gate", then X renamed "Door".
    let queue = mergeQueuedEdit([], { kind: "category", id: "x", templateId: "t1", patch: { color: "#dc2626" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "y", templateId: "t1", patch: { name: "Gate" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "x", templateId: "t1", patch: { name: "Door" } });
    expect(queue.map((edit) => (edit.kind === "category" ? edit.id : edit.kind))).toEqual(["y", "x"]);
    expect(queue[1]).toEqual({ kind: "category", id: "x", templateId: "t1", patch: { color: "#dc2626", name: "Door" } });
  });

  it("keeps renames in the order they were made when a look merges into a rename (KAL-945)", () => {
    // Offline: B "X" to "Y", then A renamed "X", then B's ring.
    let queue = mergeQueuedEdit([], { kind: "category", id: "b", templateId: "t1", patch: { name: "Y" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "a", templateId: "t1", patch: { name: "X" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "b", templateId: "t1", patch: { color: "#dc2626" } });
    expect(queue).toEqual([
      { kind: "category", id: "b", templateId: "t1", patch: { name: "Y", color: "#dc2626" } },
      { kind: "category", id: "a", templateId: "t1", patch: { name: "X" } },
    ]);
  });

  it("keeps a second rename after a rename made in between, so the first still frees its name", () => {
    // Offline: B "X" to "Y", then A renamed "X", then B renamed "Z".
    let queue = mergeQueuedEdit([], { kind: "category", id: "b", templateId: "t1", patch: { name: "Y" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "a", templateId: "t1", patch: { name: "X" } });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "b", templateId: "t1", patch: { name: "Z" } });
    expect(queue.map((edit) => (edit.kind === "category" ? `${edit.id}:${edit.patch.name}` : edit.kind))).toEqual(["b:Y", "a:X", "b:Z"]);
    // The newest name is what shows, and a later look joins the newest rename.
    queue = mergeQueuedEdit(queue, { kind: "category", id: "b", templateId: "t1", patch: { color: "#2563eb" } });
    expect(queue[2]).toEqual({ kind: "category", id: "b", templateId: "t1", patch: { name: "Z", color: "#2563eb" } });
    const shown = applyQueuedEdits([{ ...rows[0]!, categories: [{ id: "b", name: "X", color: null }] }], queue);
    expect(shown[0]!.categories[0]).toMatchObject({ name: "Z", color: "#2563eb" });
  });

  it("merges a rename in place when no other rename waits after it", () => {
    let queue = mergeQueuedEdit([], { kind: "template", id: "t1", name: "Shop" });
    queue = mergeQueuedEdit(queue, { kind: "category", id: "a", templateId: "t1", patch: { color: "#000000" } });
    queue = mergeQueuedEdit(queue, { kind: "template", id: "t1", name: "Store" });
    expect(queue).toEqual([
      { kind: "template", id: "t1", name: "Store" },
      { kind: "category", id: "a", templateId: "t1", patch: { color: "#000000" } },
    ]);
  });

  it("sends the look again without the name when the server refuses the name", async () => {
    await enqueueTemplateEdit("me", { kind: "category", id: "x", templateId: "t1", patch: { color: "#dc2626", name: "Door" } });
    await enqueueTemplateEdit("me", { kind: "template", id: "t1", name: "Taken" });
    const send = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "A category named Door already exists." })
      .mockResolvedValueOnce({ ok: true, id: "x" })
      .mockResolvedValueOnce({ ok: false, reason: "Taken." });
    expect(await replayTemplateEdits("me", send)).toEqual({ sent: 1, waiting: 0, refused: ["A category named Door already exists.", "Taken."] });
    expect(send.mock.calls[1]![0]).toEqual({ kind: "category", id: "x", templateId: "t1", patch: { color: "#dc2626" } });
    // A rename and nothing else is not sent twice.
    expect(send).toHaveBeenCalledTimes(3);
    expect(await readQueue("me")).toEqual([]);
    expect(withoutName({ kind: "template", id: "t1", name: "A", description: "B" })).toEqual({ kind: "template", id: "t1", description: "B" });
    expect(withoutName({ kind: "order", templateId: "t1", ids: [] })).toBeNull();
  });

  it("tells a refused name once, when its edit is settled, not on a run that lost the connection", async () => {
    await enqueueTemplateEdit("me", { kind: "category", id: "x", templateId: "t1", patch: { color: "#dc2626", name: "Door" } });
    const lost = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "A category named Door already exists." })
      .mockResolvedValueOnce({ ok: false, reason: "offline", offline: true });
    expect(await replayTemplateEdits("me", lost)).toEqual({ sent: 0, waiting: 1, refused: [] });
    const back = vi.fn()
      .mockResolvedValueOnce({ ok: false, reason: "A category named Door already exists." })
      .mockResolvedValueOnce({ ok: true, id: "x" });
    expect(await replayTemplateEdits("me", back)).toEqual({ sent: 1, waiting: 0, refused: ["A category named Door already exists."] });
  });

  it("shows waiting edits on the rows at once", () => {
    const shown = applyQueuedEdits(rows, [
      { kind: "template", id: "t1", description: "Floors" },
      { kind: "category", id: "b", templateId: "t1", patch: { color: "#2563eb", glyph: "D" } },
      { kind: "order", templateId: "t1", ids: ["b", "a"] },
    ]);
    expect(shown[0]).toMatchObject({ name: "Office", description: "Floors" });
    expect(shown[0]!.categories.map((c) => c.id)).toEqual(["b", "a"]);
    expect(shown[0]!.categories[0]).toMatchObject({ color: "#2563eb", glyph: "D" });
    expect(rows[0]!.categories[0]!.id).toBe("a");
  });

  it("sends what waits, keeps the rest when still offline and drops a refusal with its reason", async () => {
    await enqueueTemplateEdit("me", { kind: "template", id: "t1", name: "Shop" });
    await enqueueTemplateEdit("me", { kind: "category", id: "a", templateId: "t1", patch: { name: "camera" } });
    await enqueueTemplateEdit("me", { kind: "order", templateId: "t1", ids: ["b", "a"] });
    const send = vi.fn()
      .mockResolvedValueOnce({ ok: true, id: "t1" })
      .mockResolvedValueOnce({ ok: false, reason: "Taken." })
      .mockResolvedValueOnce({ ok: false, reason: "offline", offline: true });
    expect(await replayTemplateEdits("me", send)).toEqual({ sent: 1, waiting: 1, refused: ["Taken."] });
    expect(await readQueue("me")).toEqual([{ kind: "order", templateId: "t1", ids: ["b", "a"] }]);
  });

  it("reads a damaged queue as empty", async () => {
    store.set("walkthrough.templateEdits.me", "{nope");
    expect(await readQueue("me")).toEqual([]);
    store.set("walkthrough.templateEdits.me", JSON.stringify([{ kind: "bad" }, { kind: "order", templateId: "t", ids: [] }]));
    expect(await readQueue("me")).toEqual([{ kind: "order", templateId: "t", ids: [] }]);
  });
});
