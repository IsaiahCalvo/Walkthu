import { describe, expect, it } from "vitest";
import { isServerTrouble, throwOnServerTrouble } from "./server-trouble";

describe("no answer from the database is not a no from it", () => {
  it.each([
    { message: "TypeError: fetch failed" },
    { code: "57014", message: "canceling statement due to statement timeout" },
    { code: "PGRST002", message: "Could not query the database for the schema cache." },
    { code: "PGRST301", message: "JWT expired" },
    { code: "53300", message: "too many connections" },
  ])("trouble: $message", (error) => {
    expect(isServerTrouble(error)).toBe(true);
    expect(() => throwOnServerTrouble(error)).toThrow();
  });

  it.each([
    null,
    { code: "PGRST116", message: "Cannot coerce the result to a single JSON object" },
    { code: "42501", message: "new row violates row-level security policy" },
    { code: "23503", message: "violates foreign key constraint on connection_id" },
    { message: "Storage is full." },
  ])("a real answer: %j", (error) => {
    expect(isServerTrouble(error)).toBe(false);
    expect(() => throwOnServerTrouble(error)).not.toThrow();
  });
});
