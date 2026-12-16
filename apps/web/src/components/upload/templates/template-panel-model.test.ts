import { describe, expect, it } from "vitest";
import {
  categoryCountLabel,
  categoryMenuItems,
  phoneShowsDetail,
  templateIsReadOnly,
  templateMenuItems,
} from "./template-panel-model";

describe("template panel model (KAL-933)", () => {
  it("reads a template someone else owns as read only, never one's own or a new one", () => {
    expect(templateIsReadOnly({ owner_id: "boss" }, "me")).toBe(true);
    expect(templateIsReadOnly({ owner_id: "me" }, "me")).toBe(false);
    expect(templateIsReadOnly({ owner_id: null }, "me")).toBe(false);
    expect(templateIsReadOnly({ owner_id: "boss" }, undefined)).toBe(false);
    expect(templateIsReadOnly(null, "me")).toBe(false);
  });

  it("offers Rename, Duplicate, Copy, Share, Delete forever on a template row (Survey's order), each saying why when off", () => {
    expect(templateMenuItems({ readOnly: false, atTemplateLimit: false })).toEqual([
      { action: "rename", label: "Rename", disabledReason: undefined },
      { action: "duplicate", label: "Duplicate", disabledReason: undefined },
      { action: "copy", label: "Copy", disabledReason: undefined },
      { action: "share", label: "Share", disabledReason: undefined },
      { action: "delete", label: "Delete forever", disabledReason: undefined },
    ]);
    const limited = templateMenuItems({ readOnly: false, atTemplateLimit: true });
    expect(limited.find((item) => item.action === "duplicate")?.disabledReason).toMatch(/Free plan limit/);
    expect(limited.find((item) => item.action === "copy")?.disabledReason).toMatch(/Free plan limit.*copy/);
    expect(limited.find((item) => item.action === "rename")?.disabledReason).toBeUndefined();
    const shared = templateMenuItems({ readOnly: true, atTemplateLimit: false });
    // A shared template can still be duplicated into one's own (Survey).
    expect(shared.find((item) => item.action === "duplicate")?.disabledReason).toBeUndefined();
    expect(shared.find((item) => item.action === "copy")?.disabledReason).toBeUndefined();
    expect(
      shared.filter((item) => item.action !== "duplicate" && item.action !== "copy").every((item) => item.disabledReason?.startsWith("Only the template owner")),
    ).toBe(true);
  });

  it("offers Move and Copy apart on a tile only with another template of one's own, and nothing while it saves", () => {
    const items = categoryMenuItems({ pendingSave: false, hasOtherOwnTemplate: false });
    expect(items.map((item) => item.action)).toEqual(["rename", "duplicate", "move", "copy", "share", "delete"]);
    expect(items.find((item) => item.action === "move")?.disabledReason).toBe("Make another template first.");
    expect(items.find((item) => item.action === "copy")?.disabledReason).toBe("Make another template first.");
    expect(
      categoryMenuItems({ pendingSave: false, hasOtherOwnTemplate: true }).every((item) => !item.disabledReason),
    ).toBe(true);
    expect(
      categoryMenuItems({ pendingSave: true, hasOtherOwnTemplate: true }).every(
        (item) => item.disabledReason === "Still saving this category.",
      ),
    ).toBe(true);
  });

  it("counts Categories in words", () => {
    expect(categoryCountLabel(0)).toBe("0 categories");
    expect(categoryCountLabel(1)).toBe("1 category");
    expect(categoryCountLabel(6)).toBe("6 categories");
  });

  it("shows one template on a phone only once it is opened there", () => {
    expect(phoneShowsDetail({ phone: false, selectedTemplateId: "t1", openedTemplateId: "t1" })).toBe(false);
    expect(phoneShowsDetail({ phone: true, selectedTemplateId: "t1", openedTemplateId: null })).toBe(false);
    expect(phoneShowsDetail({ phone: true, selectedTemplateId: "t1", openedTemplateId: "t1" })).toBe(true);
    // The opened template was deleted and another got picked: back to the list.
    expect(phoneShowsDetail({ phone: true, selectedTemplateId: "t2", openedTemplateId: "t1" })).toBe(false);
    expect(phoneShowsDetail({ phone: true, selectedTemplateId: "", openedTemplateId: "" })).toBe(false);
  });
});
