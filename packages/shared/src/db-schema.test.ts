import { describe, expect, it } from "vitest";
import { parseSupabaseDbSchema, supabaseSchemaHeaders } from "./db-schema";

describe("Supabase database schema", () => {
  it("defaults to public", () => {
    expect(parseSupabaseDbSchema(undefined)).toBe("public");
    expect(parseSupabaseDbSchema("  ")).toBe("public");
  });

  it("accepts a plain schema name", () => {
    expect(parseSupabaseDbSchema(" walkthru ")).toBe("walkthru");
  });

  it("refuses anything that is not a plain name", () => {
    expect(() => parseSupabaseDbSchema("walkthru; drop")).toThrow();
    expect(() => parseSupabaseDbSchema("Walkthru")).toThrow();
  });

  it("adds profile headers only off public", () => {
    expect(supabaseSchemaHeaders("public")).toEqual({});
    expect(supabaseSchemaHeaders("walkthru")).toEqual({
      "Accept-Profile": "walkthru",
      "Content-Profile": "walkthru",
    });
  });
});
