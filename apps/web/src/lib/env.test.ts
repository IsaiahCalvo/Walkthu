import { describe, expect, it } from "vitest";

import {
  EnvValidationError,
  getPublicSupabaseEnv,
  optionalEnvValue,
  requireEnvValue,
} from "./env";

describe("requireEnvValue", () => {
  it("trims and returns configured values", () => {
    expect(requireEnvValue("TEST_ENV", "  configured  ", { context: "tests" })).toBe(
      "configured",
    );
  });

  it("throws a clear missing-env error", () => {
    expect(() => requireEnvValue("TEST_ENV", "", { context: "tests" })).toThrow(
      EnvValidationError,
    );

    try {
      requireEnvValue("TEST_ENV", undefined, { context: "tests" });
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).envName).toBe("TEST_ENV");
      expect((error as Error).message).toContain("TEST_ENV is required for tests");
    }
  });

  it("rejects invalid URL values", () => {
    expect(() =>
      requireEnvValue("TEST_URL", "not-a-url", {
        context: "tests",
        format: "url",
      }),
    ).toThrow("TEST_URL must be a valid http(s) URL for tests.");
  });
});

describe("optionalEnvValue", () => {
  it("returns a redacted not-configured result for missing optional env", () => {
    expect(
      optionalEnvValue("OPTIONAL_SECRET", "", { context: "optional tests" }),
    ).toEqual({
      configured: false,
      value: null,
      missing: ["OPTIONAL_SECRET"],
      reason: "OPTIONAL_SECRET is not configured for optional tests.",
    });
  });

  it("trims configured optional env without exposing it in errors", () => {
    expect(
      optionalEnvValue("OPTIONAL_SECRET", "  secret-value  ", {
        context: "optional tests",
      }),
    ).toEqual({
      configured: true,
      value: "secret-value",
      missing: [],
      reason: null,
    });
  });
});

describe("getPublicSupabaseEnv", () => {
  it("validates the public Supabase env contract", () => {
    expect(
      getPublicSupabaseEnv("Supabase tests", {
        url: "https://example.supabase.co",
        publishableKey: "publishable-key",
      }),
    ).toEqual({
      url: "https://example.supabase.co",
      publishableKey: "publishable-key",
      dbSchema: "public",
    });
  });

  it("reads the schema that holds Walkthru's tables", () => {
    expect(
      getPublicSupabaseEnv("Supabase tests", {
        url: "https://example.supabase.co",
        publishableKey: "publishable-key",
        dbSchema: "walkthru",
      }).dbSchema,
    ).toBe("walkthru");
  });

  it("names the missing public Supabase variable", () => {
    expect(() =>
      getPublicSupabaseEnv("Supabase tests", {
        url: "https://example.supabase.co",
      }),
    ).toThrow("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required for Supabase tests");
  });
});
