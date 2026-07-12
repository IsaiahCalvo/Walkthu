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
    });
  });

  it("validates and normalizes the mobile app URL", () => {
    expect(mobileAppUrl("https://walkthru.example///")).toBe(
      "https://walkthru.example",
    );
    expect(() => mobileAppUrl("not-a-url")).toThrow(
      "EXPO_PUBLIC_APP_URL must be a valid http(s) URL for mobile audio finalization.",
    );
  });
});
