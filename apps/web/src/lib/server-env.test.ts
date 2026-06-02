import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { EnvValidationError } from "./env";
import {
  getAiProviderServerEnv,
  getEmailServerEnv,
  getLocalTranscriptionServerEnv,
  getStripeServerEnv,
  getSupabaseServiceRoleEnv,
} from "./server-env";

describe("server-only env groups", () => {
  it("returns not-configured results for missing optional providers", () => {
    expect(getStripeServerEnv({})).toEqual({
      configured: false,
      values: null,
      missing: ["STRIPE_SECRET_KEY"],
      reason: "Stripe billing is not configured. Missing: STRIPE_SECRET_KEY.",
    });

    expect(getEmailServerEnv({})).toEqual({
      configured: false,
      values: null,
      missing: ["RESEND_API_KEY"],
      reason:
        "enterprise invite email is not configured. Missing: RESEND_API_KEY.",
    });
  });

  it("validates Supabase service-role config without leaking values", () => {
    expect(
      getSupabaseServiceRoleEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
      }),
    ).toEqual({
      configured: true,
      values: {
        url: "https://example.supabase.co",
        serviceRoleKey: "service-role-secret",
      },
      missing: [],
      reason: null,
    });

    expect(
      getSupabaseServiceRoleEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      }),
    ).toMatchObject({
      configured: false,
      missing: ["SUPABASE_SERVICE_ROLE_KEY"],
    });
  });

  it("throws redacted errors for invalid present server URLs", () => {
    expect(() =>
      getSupabaseServiceRoleEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      getLocalTranscriptionServerEnv({
        WALKTHROUGH_WHISPER_BIN: "whisper-cli",
        WALKTHROUGH_WHISPER_MODEL: "model.bin",
        WALKTHROUGH_LOCAL_LLM_URL: "not-a-url",
      }),
    ).toThrow("WALKTHROUGH_LOCAL_LLM_URL must be a valid http(s) URL");
  });

  it("maps configured Stripe settings without requiring optional prices", () => {
    expect(
      getStripeServerEnv({
        STRIPE_SECRET_KEY: "stripe-secret",
        STRIPE_WEBHOOK_SECRET: "webhook-secret",
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test",
        STRIPE_PRO_PRICE_ID: "price_legacy",
        STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME: "walkthru_ai_tokens",
      }),
    ).toEqual({
      configured: true,
      values: {
        secretKey: "stripe-secret",
        webhookSecret: "webhook-secret",
        publishableKey: "pk_test",
        priceIds: {
          pro50: "price_legacy",
          pro75: null,
          pro100: null,
          pro150: null,
          enterprise: null,
          enterpriseClaudeUsage: null,
        },
        usageEventName: "walkthru_ai_tokens",
      },
      missing: [],
      reason: null,
    });
  });

  it("maps AI providers independently so one missing provider does not disable all", () => {
    const env = getAiProviderServerEnv({
      WALKTHROUGH_DEEPGRAM_API_KEY: "deepgram-secret",
      WALKTHROUGH_DEEPGRAM_MODEL: "nova-test",
      WALKTHROUGH_DEEPGRAM_DIARIZE: "true",
      ASSEMBLYAI_API_KEY: "assembly-secret",
      WALKTHROUGH_ASSEMBLYAI_MODEL: "universal-test",
      WALKTHROUGH_ASSEMBLYAI_POLL_MS: "5000",
      WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS: "120000",
      OPENAI_API_KEY: "openai-secret",
    });

    expect(env.deepgram).toMatchObject({
      configured: true,
      values: {
        apiKey: "deepgram-secret",
        model: "nova-test",
        diarize: true,
      },
    });
    expect(env.assemblyai).toMatchObject({
      configured: true,
      values: {
        apiKey: "assembly-secret",
        model: "universal-test",
        baseUrl: "https://api.assemblyai.com",
        pollMs: 5000,
        timeoutMs: 120000,
      },
    });
    expect(env.openai).toMatchObject({
      configured: true,
      values: {
        apiKey: "openai-secret",
        schemaFallbackModel: "gpt-4o-mini",
      },
    });
    expect(env.gemini).toMatchObject({
      configured: false,
      missing: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    });
  });

  it("keeps local transcription optional but validates configured values", () => {
    expect(getLocalTranscriptionServerEnv({})).toMatchObject({
      configured: false,
      missing: ["WALKTHROUGH_WHISPER_BIN", "WALKTHROUGH_WHISPER_MODEL"],
    });

    expect(
      getLocalTranscriptionServerEnv({
        WALKTHROUGH_WHISPER_BIN: "whisper-cli",
        WALKTHROUGH_WHISPER_MODEL: "model.bin",
        WALKTHROUGH_WHISPER_DEVICE: "mps",
        WALKTHROUGH_WHISPER_TIMEOUT_MS: "120000",
      }),
    ).toMatchObject({
      configured: true,
      values: {
        whisperBin: "whisper-cli",
        whisperModel: "model.bin",
        whisperDevice: "mps",
        timeoutMs: 120000,
        localLlmModel: "qwen3:8b",
      },
    });
  });
});
