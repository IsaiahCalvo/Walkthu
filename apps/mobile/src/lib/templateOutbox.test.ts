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

import { applyQueuedEdits, enqueueTemplateEdit, mergeQueuedEdit, readQueue, replayTemplateEdits, type TemplateView } from "./templateOutbox";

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
