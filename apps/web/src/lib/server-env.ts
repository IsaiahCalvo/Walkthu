import "server-only";

import {
  type EnvFormat,
  EnvValidationError,
  optionalEnvValue,
} from "./env";

type EnvInput = Record<string, string | undefined>;

export type OptionalServerConfig<T> =
  | {
      configured: true;
      values: T;
      missing: [];
      reason: null;
    }
  | {
      configured: false;
      values: null;
      missing: string[];
      reason: string;
    };

export type SupabaseServiceRoleEnv = {
  url: string;
  serviceRoleKey: string;
};

export type StripeServerEnv = {
  secretKey: string;
  webhookSecret: string | null;
  publishableKey: string | null;
  priceIds: {
    pro50: string | null;
    pro75: string | null;
    pro100: string | null;
    pro150: string | null;
    enterprise: string | null;
    enterpriseClaudeUsage: string | null;
  };
  usageEventName: string;
};

export type EmailServerEnv = {
  brevoApiKey: string;
  inviteEmailFrom: string | null;
};

export type AiProviderServerEnv = {
  deepgram: OptionalServerConfig<{
    apiKey: string;
    model: string;
    diarize: boolean;
  }>;
  assemblyai: OptionalServerConfig<{
    apiKey: string;
    model: string;
    baseUrl: string;
    pollMs: number;
    timeoutMs: number;
  }>;
  openai: OptionalServerConfig<{
    apiKey: string;
    schemaFallbackModel: string;
  }>;
  gemini: OptionalServerConfig<{
    apiKey: string;
    model: string;
    quality: string;
  }>;
};

export type LocalTranscriptionServerEnv = {
  whisperBin: string;
  whisperModel: string;
  ffmpegBin: string | null;
  whisperArgs: string | null;
  whisperDevice: string | null;
  timeoutMs: number;
  localLlmUrl: string | null;
  localLlmModel: string;
};

export function getSupabaseServiceRoleEnv(
  input: EnvInput = readServerEnv(),
): OptionalServerConfig<SupabaseServiceRoleEnv> {
  return optionalServerConfig(
    "Supabase service role",
    {
      NEXT_PUBLIC_SUPABASE_URL: {
        key: "url",
        value: input.NEXT_PUBLIC_SUPABASE_URL,
        format: "url",
      },
      SUPABASE_SERVICE_ROLE_KEY: {
        key: "serviceRoleKey",
        value: input.SUPABASE_SERVICE_ROLE_KEY,
      },
    },
  );
}

export function getStripeServerEnv(
  input: EnvInput = readServerEnv(),
): OptionalServerConfig<StripeServerEnv> {
  const secretKey = optionalEnvValue(
    "STRIPE_SECRET_KEY",
    input.STRIPE_SECRET_KEY,
    { context: "Stripe billing" },
  );
  if (!secretKey.configured) {
    return notConfigured("Stripe billing", secretKey.missing);
  }

  return {
    configured: true,
    values: {
      secretKey: secretKey.value,
      webhookSecret: optionalTrim(input.STRIPE_WEBHOOK_SECRET),
      publishableKey: optionalTrim(input.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY),
      priceIds: {
        pro50:
          optionalTrim(input.STRIPE_PRO_50_PRICE_ID) ??
          optionalTrim(input.STRIPE_PRO_PRICE_ID),
        pro75: optionalTrim(input.STRIPE_PRO_75_PRICE_ID),
        pro100: optionalTrim(input.STRIPE_PRO_100_PRICE_ID),
        pro150: optionalTrim(input.STRIPE_PRO_150_PRICE_ID),
        enterprise: optionalTrim(input.STRIPE_ENTERPRISE_PRICE_ID),
        enterpriseClaudeUsage: optionalTrim(
          input.STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID,
        ),
      },
      usageEventName:
        optionalTrim(input.STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME) ??
        "ai_usage",
    },
    missing: [],
    reason: null,
  };
}

export function getEmailServerEnv(
  input: EnvInput = readServerEnv(),
): OptionalServerConfig<EmailServerEnv> {
  const brevoApiKey = optionalEnvValue(
    "BREVO_API_KEY",
    input.BREVO_API_KEY,
    { context: "enterprise invite email" },
  );
  if (!brevoApiKey.configured) {
    return notConfigured("enterprise invite email", brevoApiKey.missing);
  }

  return {
    configured: true,
    values: {
      brevoApiKey: brevoApiKey.value,
      inviteEmailFrom: optionalTrim(input.INVITE_EMAIL_FROM),
    },
    missing: [],
    reason: null,
  };
}

export function getAiProviderServerEnv(
  input: EnvInput = readServerEnv(),
): AiProviderServerEnv {
  return {
    deepgram: getDeepgramEnv(input),
    assemblyai: getAssemblyAiEnv(input),
    openai: getOpenAiEnv(input),
    gemini: getGeminiEnv(input),
  };
}

export function getLocalTranscriptionServerEnv(
  input: EnvInput = readServerEnv(),
): OptionalServerConfig<LocalTranscriptionServerEnv> {
  const whisperBin =
    optionalTrim(input.WALKTHROUGH_WHISPER_BIN) ??
    optionalTrim(input.WHISPER_CPP_BIN);
  const whisperModel =
    optionalTrim(input.WALKTHROUGH_WHISPER_MODEL) ??
    optionalTrim(input.WHISPER_CPP_MODEL);
  const missing = [
    ...(whisperBin ? [] : ["WALKTHROUGH_WHISPER_BIN"]),
    ...(whisperModel ? [] : ["WALKTHROUGH_WHISPER_MODEL"]),
  ];

  if (!whisperBin || !whisperModel) {
    return notConfigured("local transcription", missing);
  }

  return {
    configured: true,
    values: {
      whisperBin,
      whisperModel,
      ffmpegBin: optionalTrim(input.WALKTHROUGH_FFMPEG_BIN),
      whisperArgs: optionalTrim(input.WALKTHROUGH_WHISPER_ARGS),
      whisperDevice:
        optionalTrim(input.WALKTHROUGH_WHISPER_DEVICE) ??
        optionalTrim(input.WHISPER_CPP_DEVICE),
      timeoutMs: parsePositiveInteger(
        input.WALKTHROUGH_WHISPER_TIMEOUT_MS,
        30 * 60 * 1000,
        "WALKTHROUGH_WHISPER_TIMEOUT_MS",
      ),
      localLlmUrl: optionalUrl(
        "WALKTHROUGH_LOCAL_LLM_URL",
        input.WALKTHROUGH_LOCAL_LLM_URL,
        "local meeting-intelligence fallback",
      ),
      localLlmModel:
        optionalTrim(input.WALKTHROUGH_LOCAL_LLM_MODEL) ?? "qwen3:8b",
    },
    missing: [],
    reason: null,
  };
}

function getDeepgramEnv(
  input: EnvInput,
): OptionalServerConfig<AiProviderServerEnv["deepgram"] extends OptionalServerConfig<infer T> ? T : never> {
  const apiKey =
    optionalTrim(input.DEEPGRAM_API_KEY) ??
    optionalTrim(input.WALKTHROUGH_DEEPGRAM_API_KEY);
  if (!apiKey) {
    return notConfigured("Deepgram transcription", [
      "DEEPGRAM_API_KEY",
      "WALKTHROUGH_DEEPGRAM_API_KEY",
    ]);
  }

  return {
    configured: true,
    values: {
      apiKey,
      model: optionalTrim(input.WALKTHROUGH_DEEPGRAM_MODEL) ?? "nova-3",
      diarize: input.WALKTHROUGH_DEEPGRAM_DIARIZE === "true",
    },
    missing: [],
    reason: null,
  };
}

function getAssemblyAiEnv(
  input: EnvInput,
): OptionalServerConfig<AiProviderServerEnv["assemblyai"] extends OptionalServerConfig<infer T> ? T : never> {
  const apiKey =
    optionalTrim(input.ASSEMBLYAI_API_KEY) ??
    optionalTrim(input.WALKTHROUGH_ASSEMBLYAI_API_KEY);
  if (!apiKey) {
    return notConfigured("AssemblyAI transcription", [
      "ASSEMBLYAI_API_KEY",
      "WALKTHROUGH_ASSEMBLYAI_API_KEY",
    ]);
  }

  return {
    configured: true,
    values: {
      apiKey,
      model: optionalTrim(input.WALKTHROUGH_ASSEMBLYAI_MODEL) ?? "universal-2",
      baseUrl:
        optionalUrl(
          "WALKTHROUGH_ASSEMBLYAI_BASE_URL",
          input.WALKTHROUGH_ASSEMBLYAI_BASE_URL,
          "AssemblyAI transcription",
        ) ?? "https://api.assemblyai.com",
      pollMs: parsePositiveInteger(
        input.WALKTHROUGH_ASSEMBLYAI_POLL_MS,
        3_000,
        "WALKTHROUGH_ASSEMBLYAI_POLL_MS",
        "AssemblyAI transcription",
      ),
      timeoutMs: parsePositiveInteger(
        input.WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS,
        10 * 60 * 1000,
        "WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS",
        "AssemblyAI transcription",
      ),
    },
    missing: [],
    reason: null,
  };
}

function getOpenAiEnv(
  input: EnvInput,
): OptionalServerConfig<AiProviderServerEnv["openai"] extends OptionalServerConfig<infer T> ? T : never> {
  const apiKey = optionalTrim(input.OPENAI_API_KEY);
  if (!apiKey) {
    return notConfigured("OpenAI transcription and schema fallback", [
      "OPENAI_API_KEY",
    ]);
  }

  return {
    configured: true,
    values: {
      apiKey,
      // OpenAI shuts gpt-4o-mini down on Jan 14, 2027; the notes call
      // (meeting-intelligence-server.ts) defaults to gpt-6-luna.
      schemaFallbackModel:
        optionalTrim(input.WALKTHROUGH_GPT_SCHEMA_FALLBACK_MODEL) ??
        "gpt-6-luna",
    },
    missing: [],
    reason: null,
  };
}

function getGeminiEnv(
  input: EnvInput,
): OptionalServerConfig<AiProviderServerEnv["gemini"] extends OptionalServerConfig<infer T> ? T : never> {
  const apiKey =
    optionalTrim(input.GEMINI_API_KEY) ??
    optionalTrim(input.GOOGLE_GENERATIVE_AI_API_KEY);
  if (!apiKey) {
    return notConfigured("Gemini meeting intelligence", [
      "GEMINI_API_KEY",
      "GOOGLE_GENERATIVE_AI_API_KEY",
    ]);
  }

  return {
    configured: true,
    values: {
      apiKey,
      model: optionalTrim(input.WALKTHROUGH_GEMINI_MODEL) ?? "gemini-2.5-flash",
      quality: optionalTrim(input.WALKTHROUGH_GEMINI_QUALITY) ?? "balanced",
    },
    missing: [],
    reason: null,
  };
}

function optionalServerConfig<T>(
  context: string,
  fields: Record<
    string,
    { key: keyof T & string; value: string | undefined; format?: EnvFormat }
  >,
): OptionalServerConfig<T> {
  const missing: string[] = [];
  const values: Record<string, string> = {};

  for (const [envName, field] of Object.entries(fields)) {
    const result = optionalEnvValue(envName, field.value, {
      context,
      format: field.format,
    });
    if (!result.configured) {
      missing.push(...result.missing);
      continue;
    }
    values[field.key] = result.value;
  }

  if (missing.length > 0) {
    return notConfigured(context, missing);
  }

  return {
    configured: true,
    values: values as T,
    missing: [],
    reason: null,
  };
}

function notConfigured<T>(
  context: string,
  missing: string[],
): OptionalServerConfig<T> {
  return {
    configured: false,
    values: null,
    missing,
    reason: `${context} is not configured. Missing: ${missing.join(", ")}.`,
  };
}

function optionalTrim(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function optionalUrl(envName: string, value: string | undefined, context: string) {
  const trimmed = optionalTrim(value);
  if (!trimmed) return null;
  const result = optionalEnvValue(envName, trimmed, { context, format: "url" });
  if (!result.configured) return null;
  return result.value;
}

function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
  envName: string,
  context = "local transcription",
) {
  const trimmed = optionalTrim(value);
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new EnvValidationError(
      envName,
      `${envName} must be a positive integer for ${context}.`,
    );
  }
  return parsed;
}

function readServerEnv(): EnvInput {
  return process.env;
}
