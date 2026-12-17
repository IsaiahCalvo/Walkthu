import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; ops: Array<[string, unknown[]]> };
const db = vi.hoisted(() => {
  const state = { calls: [] as Call[], respond: (_call: Call): unknown => ({ data: null, error: null }) };
  function builder(table: string) {
    const call: Call = { table, ops: [] };
    state.calls.push(call);
    const proxy: unknown = new Proxy({}, {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
            Promise.resolve().then(() => state.respond(call)).then(resolve, reject);
        }
        return (...args: unknown[]) => {
          call.ops.push([String(prop), args]);
          return proxy;
        };
      },
    });
    return proxy;
  }
  const storage = { copy: vi.fn(async () => ({ error: null })), upload: vi.fn(async () => ({ error: null })), remove: vi.fn(async () => ({})) };
  return { state, storage, client: { from: builder, schema: () => ({ from: builder }), storage: { from: () => storage } } };
});
vi.mock("@/lib/supabase", () => ({ supabase: db.client }));
vi.mock("@/lib/releaseChannel", () => ({ isMobileFeatureOn: () => false }));

import {
  TEMPLATE_LIMIT_REASON,
  accountPlanFrom,
  addCategory,
  cleanTemplateName,
  createTemplate,
  deleteTemplates,
  duplicateCategories,
  duplicateCategory,
  isNetworkError,
  nameTooLongHint,
  newId,
  reorderCategories,
  renameTemplate,
  shareTemplateItem,
  templateLimitFor,
  updateCategory,
  uploadCategoryIcon,
} from "./templateEdits";

const op = (call: Call | undefined, name: string) => call?.ops.find(([n]) => n === name)?.[1];
const ops = (call: Call | undefined, name: string) => (call?.ops ?? []).filter(([n]) => n === name).map(([, args]) => args);
const writes = (name: string) => db.state.calls.filter((call) => op(call, name));

beforeEach(() => {
  db.state.calls = [];
  db.state.respond = () => ({ data: null, error: null });
  vi.clearAllMocks();
});

describe("names, plans and errors", () => {
  it("checks names the way the web does", () => {
    expect(cleanTemplateName("  Cameras  ", "Template name")).toEqual({ ok: true, value: "Cameras" });
    expect(cleanTemplateName("   ", "Category name")).toEqual({ ok: false, reason: "Category name cannot be blank." });
    expect(cleanTemplateName("x".repeat(81), "Template name").ok).toBe(false);
    expect(nameTooLongHint("x".repeat(82), "Template name")).toBe("Template name is too long (82/80 chars).");
    expect(nameTooLongHint("Office", "Template name")).toBeNull();
    expect(duplicateCategory(" camera ", ["Camera", "Door"])).toBe('A category named "camera" already exists in this template.');
    expect(duplicateCategory("Reader", ["Camera"])).toBeNull();
  });

  it("reads the plan as the web does and caps Templates on Free only", () => {
    expect(accountPlanFrom({ accountPlan: "pro" })).toBe("pro");
    expect(accountPlanFrom({ account_plan: "weird" })).toBe("free");
    expect(templateLimitFor(undefined)).toBe(1);
    expect(templateLimitFor("free")).toBe(1);
    expect(templateLimitFor("pro")).toBeNull();
    expect(templateLimitFor("developer")).toBeNull();
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("tells a dropped connection from a refusal", async () => {
    expect(isNetworkError(new TypeError("Network request failed"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: Network request failed", code: "" })).toBe(true);
    expect(isNetworkError({ message: "new row violates row-level security", code: "42501" })).toBe(false);
    db.state.respond = () => ({ data: null, error: { message: "TypeError: Network request failed", code: "" } });
    expect(await renameTemplate("me", "t1", "Office")).toMatchObject({ ok: false, offline: true });
  });
});

describe("templates", () => {
  it("refuses a second template on Free before writing, and saves a trimmed description", async () => {
    db.state.respond = (call) => (op(call, "select")?.[1] ? { count: 1, error: null } : { data: { id: "t9" }, error: null });
    expect(await createTemplate("me", "free", "Office")).toEqual({ ok: false, reason: TEMPLATE_LIMIT_REASON });
    expect(writes("insert")).toHaveLength(0);
    expect(await createTemplate("me", "pro", " Office ", "  For offices  ")).toEqual({ ok: true, id: "t9" });
    expect(op(writes("insert")[0], "insert")).toEqual([{ owner_id: "me", name: "Office", description: "For offices" }]);
  });

  it("renames only one's own active template and says who may", async () => {
    db.state.respond = () => ({ data: [], error: null });
    expect(await renameTemplate("me", "t1", "Office")).toEqual({ ok: false, reason: "Only the template owner can rename this template." });
    const update = writes("update")[0];
    expect(op(update, "update")).toEqual([{ name: "Office" }]);
    expect(ops(update, "eq")).toContainEqual(["owner_id", "me"]);
    expect(ops(update, "is")).toContainEqual(["deleted_at", null]);
  });

  it("lets go of a deleted template's Categories, then marks only owned ones deleted", async () => {
    db.state.respond = (call) => (call.table === "templates" && op(call, "select") ? { data: [{ id: "mine" }], error: null } : { error: null });
    expect(await deleteTemplates("me", ["mine", "theirs"])).toEqual({ ok: true, count: 1 });
    const [detach, remove] = writes("update");
    expect(detach?.table).toBe("node_types");
    expect(op(detach, "update")).toEqual([{ template_id: null }]);
    expect(op(detach, "in")).toEqual(["template_id", ["mine"]]);
    expect(remove?.table).toBe("templates");
    expect(Object.keys((op(remove, "update")![0] as object))).toEqual(["deleted_at"]);
  });
});

describe("Categories", () => {
  it("adds a Category with an unused ring and a white fill at the end", async () => {
    db.state.respond = (call) => {
      if (call.table === "templates") return { data: { id: "t1", organization_id: "org" }, error: null };
      if (op(call, "insert")) return { data: { id: "c9" }, error: null };
      return { data: [{ name: "Camera", color: "#000000", sort_order: 4 }], error: null };
    };
    expect(await addCategory("me", "t1", " Door ", () => 0)).toEqual({ ok: true, id: "c9" });
    expect(op(writes("insert")[0], "insert")).toEqual([expect.objectContaining({
      owner_id: "me", organization_id: "org", template_id: "t1", walkthrough_id: null,
      name: "Door", color: "#dc2626", fill_color: "#ffffff", sort_order: 5,
    })]);
    expect(await addCategory("me", "t1", "camera")).toEqual({ ok: false, reason: 'A category named "camera" already exists in this template.' });
  });

  it("renames a Category unless a sibling has the name, and an icon-only look drops its colours", async () => {
    db.state.respond = (call) => {
      if (op(call, "maybeSingle")) return { data: { owner_id: "me", walkthrough_id: null, template_id: "t1" }, error: null };
      if (op(call, "update")) return { error: null };
      return { data: [{ id: "c1", name: "Door" }, { id: "c2", name: "Camera" }], error: null };
    };
    expect(await updateCategory("me", "c1", { name: "camera" })).toEqual({ ok: false, reason: 'A category named "camera" already exists in this template.' });
    expect(await updateCategory("me", "c1", { name: "Doors", icon_mode: "fullbleed", color: "#000000" })).toEqual({ ok: true, id: "c1" });
    expect(op(writes("update")[0], "update")).toEqual([{ name: "Doors", icon_mode: "fullbleed", color: null, fill_color: null, text_color: null }]);
    expect(await updateCategory("me", "c1", { icon_storage_path: "other/templates/node-types/c1/a.png" }))
      .toEqual({ ok: false, reason: "Icon storage path does not match category." });
  });

  it("refuses a stale order and saves a full one", async () => {
    db.state.respond = (call) => (call.table === "templates" ? { data: { id: "t1" }, error: null }
      : op(call, "update") ? { error: null } : { data: [{ id: "a" }, { id: "b" }], error: null });
    expect(await reorderCategories("me", "t1", ["a"])).toEqual({ ok: false, reason: "Category order is out of date. Refresh and try again." });
    expect(await reorderCategories("me", "t1", ["b", "a"])).toEqual({ ok: true, id: "t1" });
    expect(writes("update").map((call) => op(call, "update")?.[0])).toEqual([{ sort_order: 0 }, { sort_order: 1 }]);
    expect(await reorderCategories("me", "t1", ["a", "a"])).toEqual({ ok: false, reason: "Category order contains duplicates." });
  });

  it("duplicates as \"<name> copy\" at the end of the same template", async () => {
    const row = { id: "c1", owner_id: "me", organization_id: null, template_id: "t1", name: "Door", color: "#000000", fill_color: "#ffffff",
      text_color: null, glyph: "D", icon_storage_path: null, icon_mode: null, icon_offset_x: null, icon_offset_y: null, icon_scale: null, sort_order: 0 };
    db.state.respond = (call) => (op(call, "maybeSingle") ? { data: { sort_order: 6 }, error: null }
      : op(call, "insert") ? { error: null } : { data: [row], error: null });
    expect(await duplicateCategories("me", ["c1"])).toEqual({ ok: true, count: 1 });
    expect(op(writes("insert")[0], "insert")).toEqual([[expect.objectContaining({ name: "Door copy", sort_order: 7, glyph: "D", template_id: "t1" })]]);
  });

  it("uploads an icon only into the Category's own folder", async () => {
    db.state.respond = (call) => (op(call, "maybeSingle") ? { data: { owner_id: "me", walkthrough_id: null, template_id: "t1" }, error: null } : { error: null });
    const result = await uploadCategoryIcon("me", "c1", new ArrayBuffer(10));
    expect(result.ok).toBe(true);
    const path = (db.storage.upload.mock.calls[0] as unknown[])[0] as string;
    expect(path).toMatch(/^me\/templates\/node-types\/c1\/[0-9a-f-]+\.png$/);
    expect(op(writes("update")[0], "update")).toEqual([{ icon_storage_path: path, icon_offset_x: 0, icon_offset_y: 0, icon_scale: 1 }]);
    expect(await uploadCategoryIcon("me", "c1", new ArrayBuffer(6 * 1024 * 1024))).toEqual({ ok: false, reason: "Image is too large. Use 5 MB or less." });
  });
});

describe("sharing", () => {
  it("checks the address before reading anything", async () => {
    expect(await shareTemplateItem({ userId: "me", userEmail: "Me@x.com", kind: "template", id: "t1", recipientEmail: "me@x.com " }))
      .toEqual({ ok: false, reason: "That's your own email. You already have this." });
    expect(await shareTemplateItem({ userId: "me", userEmail: "me@x.com", kind: "template", id: "t1", recipientEmail: "nope" }))
      .toEqual({ ok: false, reason: "Enter a full email address, like name@example.com." });
    expect(db.state.calls).toHaveLength(0);
  });
});
