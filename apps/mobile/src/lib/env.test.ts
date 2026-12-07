import { describe, expect, it } from "vitest";
import {
  MobileEnvValidationError,
  mobileAppUrl,
  requireMobileEnvValue,
  supabaseEnv,
} from "./env";

describe("mobile env validation", () => {
  it("trims configured required values", () => {
    expect(
      requireMobileEnvValue("EXPO_PUBLIC_TEST", "  configured  ", {
        context: "tests",
      }),
    ).toBe("configured");
  });

  it("rejects missing required values with the mobile variable name", () => {
    expect(() =>
      requireMobileEnvValue("EXPO_PUBLIC_TEST", "", { context: "tests" }),
    ).toThrow(MobileEnvValidationError);

    try {
      requireMobileEnvValue("EXPO_PUBLIC_TEST", undefined, {
        context: "tests",
      });
    } catch (error) {
      expect(error).toBeInstanceOf(MobileEnvValidationError);
      expect((error as MobileEnvValidationError).envName).toBe(
        "EXPO_PUBLIC_TEST",
      );
      expect((error as Error).message).toContain(
        "Set EXPO_PUBLIC_TEST in apps/mobile/.env or the Expo environment.",
      );
    }
  });

  it("rejects invalid mobile Supabase URLs", () => {
    expect(() =>
      supabaseEnv({
        url: "not-a-url",
        publishableKey: "publishable-key",
      }),
    ).toThrow(
      "EXPO_PUBLIC_SUPABASE_URL must be a valid http(s) URL for mobile Supabase client.",
    );
  });

  it("requires explicit Expo public Supabase configuration", () => {
    expect(() =>
      supabaseEnv({
        url: "https://example.supabase.co",
      }),
    ).toThrow(
      "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required for mobile Supabase client.",
    );

    expect(
      supabaseEnv({
        url: "https://example.supabase.co",
        publishableKey: "publishable-key",
      }),
    ).toEqual({
      url: "https://example.supabase.co",
      publishableKey: "publishable-key",
      dbSchema: "public",
    });

    expect(
      supabaseEnv({
        url: "https://example.supabase.co",
        publishableKey: "publishable-key",
        dbSchema: "walkthru",
      }).dbSchema,
    ).toBe("walkthru");
  });

  it("validates and normalizes the mobile app URL", () => {
    expect(mobileAppUrl("https://walkthru.example///")).toBe(
      "https://walkthru.example",
    );
    expect(() => mobileAppUrl("not-a-url")).toThrow(
      "EXPO_PUBLIC_APP_URL must be a valid http(s) URL for mobile audio finalization.",
    );
    expect(() => mobileAppUrl("http://walkthru.example")).toThrow(
      "EXPO_PUBLIC_APP_URL must use HTTPS outside loopback development",
    );
    expect(mobileAppUrl("http://localhost:3000///")).toBe(
      "http://localhost:3000",
    );
    expect(mobileAppUrl("http://127.0.0.1:3000")).toBe(
      "http://127.0.0.1:3000",
    );
  });

  it("requires HTTPS for a remote Supabase project", () => {
    expect(() =>
      supabaseEnv({
        url: "http://project.supabase.co",
        publishableKey: "publishable-key",
      }),
    ).toThrow(
      "EXPO_PUBLIC_SUPABASE_URL must use HTTPS outside loopback development",
    );
    expect(
      supabaseEnv({
        url: "http://localhost:54321",
        publishableKey: "publishable-key",
      }),
    ).toMatchObject({ url: "http://localhost:54321" });
  });
});

describe("public defaults", () => {
  it("falls back to the live suite when no .env was present", async () => {
    const { PUBLIC_DEFAULTS, orDefault } = await import("./publicDefaults");
    expect(orDefault(undefined, PUBLIC_DEFAULTS.supabaseUrl)).toBe(PUBLIC_DEFAULTS.supabaseUrl);
    expect(orDefault("  ", "x")).toBe("x");
    expect(orDefault("https://dev.example", "x")).toBe("https://dev.example");
    const env = supabaseEnv({
      url: PUBLIC_DEFAULTS.supabaseUrl,
      publishableKey: PUBLIC_DEFAULTS.supabasePublishableKey,
      dbSchema: PUBLIC_DEFAULTS.supabaseDbSchema,
    });
    expect(env.dbSchema).toBe("walkthru");
    expect(mobileAppUrl(PUBLIC_DEFAULTS.appUrl)).toBe("https://walkthru.kalvoe.com");
  });
});
