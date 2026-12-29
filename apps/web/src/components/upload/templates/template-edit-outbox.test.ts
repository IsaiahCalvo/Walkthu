// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/template-actions", () => ({
  reorderTemplateNodeTypesAction: vi.fn(),
  updateTemplateAction: vi.fn(),
  updateTemplateNodeTypeAction: vi.fn(),
}));

import {
  flushPendingTemplateEdits,
  listPendingTemplateEdits,
  saveTemplateEdit,
  type TemplateEditEnv,
} from "./template-edit-outbox";

function env(overrides: Partial<TemplateEditEnv> = {}): TemplateEditEnv {
  return {
    updateTemplate: vi.fn(async () => ({ ok: true as const })),
    updateCategory: vi.fn(async () => ({ ok: true as const })),
    reorder: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  };
}

const offline = vi.fn(async () => {
  throw new TypeError("Failed to fetch");
});

describe("template edits with no connection", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps edits to one Category as one save", async () => {
    const down = env({ updateCategory: offline });
    expect(await saveTemplateEdit({ kind: "category", id: "c1", fields: { color: "#111111" } }, down)).toEqual({
      ok: true,
      queued: true,
    });
    await saveTemplateEdit({ kind: "category", id: "c1", fields: { glyph: "A" } }, down);
    expect(listPendingTemplateEdits()).toEqual([
      { kind: "category", id: "c1", fields: { color: "#111111", glyph: "A" } },
    ]);
  });

  it("sends a newer edit behind the waiting one, so the old value never lands last", async () => {
    await saveTemplateEdit({ kind: "template", id: "t1", name: "Old" }, env({ updateTemplate: offline }));
    const up = env();
    await saveTemplateEdit({ kind: "template", id: "t1", name: "New" }, up);
    await flushPendingTemplateEdits(up);
    expect(up.updateTemplate).toHaveBeenCalledTimes(1);
    expect(up.updateTemplate).toHaveBeenCalledWith({ templateId: "t1", name: "New" });
    expect(listPendingTemplateEdits()).toEqual([]);
  });

  it("puts an older edit that fails late under the newer one (KAL-1048)", async () => {
    let lose = (_: Error) => {};
    const updateCategory = vi.fn(async () => ({ ok: true as const }));
    updateCategory.mockImplementationOnce(() => new Promise((_, reject) => { lose = reject; }));
    const up = env({ updateCategory });
    const older = saveTemplateEdit({ kind: "category", id: "c1", fields: { name: "Old", color: "#111111" } }, up);
    expect(await saveTemplateEdit({ kind: "category", id: "c1", fields: { name: "New" } }, up)).toEqual({ ok: true, queued: true });
    expect(updateCategory).toHaveBeenCalledTimes(1);
    lose(new TypeError("Failed to fetch"));
    expect(await older).toEqual({ ok: true, queued: true });
    await flushPendingTemplateEdits(up);
    expect(updateCategory).toHaveBeenCalledTimes(2);
    expect(updateCategory).toHaveBeenLastCalledWith({ nodeTypeId: "c1", name: "New", color: "#111111" });
    expect(listPendingTemplateEdits()).toEqual([]);
  });

  it("stops while the server still can't be reached, and drops a refusal", async () => {
    await saveTemplateEdit({ kind: "order", id: "t1", nodeTypeIds: ["b", "a"] }, env({ reorder: offline }));
    await saveTemplateEdit({ kind: "template", id: "t2", name: "Lobby" }, env({ updateTemplate: offline }));

    expect(await flushPendingTemplateEdits(env({ reorder: offline }))).toBe(0);
    expect(listPendingTemplateEdits()).toHaveLength(2);

    const refused = vi.fn();
    const up = env({
      reorder: vi.fn(async () => ({ ok: false as const, reason: "Category order changed." })),
      onRefused: refused,
    });
    expect(await flushPendingTemplateEdits(up)).toBe(1);
    expect(refused).toHaveBeenCalledWith(
      { kind: "order", id: "t1", nodeTypeIds: ["b", "a"] },
      "Category order changed.",
    );
    expect(listPendingTemplateEdits()).toEqual([]);
  });
});
