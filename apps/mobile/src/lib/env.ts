export class MobileEnvValidationError extends Error {
  readonly envName: string;

  constructor(envName: string, message: string) {
    super(message);
    this.name = "MobileEnvValidationError";
    this.envName = envName;
  }
}

type EnvFormat = "url";

export function requiredEnv(name: string) {
  const value = process.env[name];

  return requireMobileEnvValue(name, value, { context: "mobile app" });
}

export function requireMobileEnvValue(
  name: string,
  value: string | undefined,
  options: { context: string; format?: EnvFormat },
) {
  const trimmed = value?.trim();

  if (!trimmed) {
    throw new MobileEnvValidationError(
      name,
      `${name} is required for ${options.context}. Set ${name} in apps/mobile/.env or the Expo environment.`,
    );
  }

  if (options.format === "url" && !isHttpUrl(trimmed)) {
    throw new MobileEnvValidationError(
      name,
      `${name} must be a valid http(s) URL for ${options.context}.`,
    );
  }

  return trimmed;
}

export type MobileSupabaseEnvInput = {
  url?: string;
  publishableKey?: string;
};

export function mobileAppUrl(value = process.env.EXPO_PUBLIC_APP_URL) {
  return requireMobileEnvValue("EXPO_PUBLIC_APP_URL", value, {
    context: "mobile audio finalization",
    format: "url",
  }).replace(/\/+$/, "");
}

export function supabaseEnv(
  input: MobileSupabaseEnvInput = readMobileSupabaseEnv(),
) {
  return {
    url: requireMobileEnvValue("EXPO_PUBLIC_SUPABASE_URL", input.url, {
      context: "mobile Supabase client",
      format: "url",
    }),
    publishableKey: requireMobileEnvValue(
      "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      input.publishableKey,
      { context: "mobile Supabase client" },
    ),
  };
}

function readMobileSupabaseEnv(): MobileSupabaseEnvInput {
  return {
    url: process.env.EXPO_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

function isHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
