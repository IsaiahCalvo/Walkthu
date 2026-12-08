import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { cleanTemplateName, duplicateCategory, newId, templateLimitFor } from "./templateEdits";

describe("making templates on the phone", () => {
  it("checks names the way the web does", () => {
    expect(cleanTemplateName("  Cameras  ", "Template name")).toEqual({ ok: true, value: "Cameras" });
    expect(cleanTemplateName("   ", "Category name")).toEqual({ ok: false, reason: "Category name cannot be blank." });
    expect(cleanTemplateName("x".repeat(81), "Template name").ok).toBe(false);
  });

  it("refuses a second Category with the same name", () => {
    expect(duplicateCategory(" camera ", ["Camera", "Door"])).toBe('A category named "camera" already exists in this template.');
    expect(duplicateCategory("Reader", ["Camera"])).toBeNull();
  });

  it("caps Templates on the Free plan only", () => {
    expect(templateLimitFor(undefined)).toBe(1);
    expect(templateLimitFor("free")).toBe(1);
    expect(templateLimitFor("pro")).toBeNull();
    expect(templateLimitFor("developer")).toBeNull();
  });

  it("makes ids shaped like UUIDs", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
