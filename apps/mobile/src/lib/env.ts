import { parseSupabaseDbSchema } from "@walkthrough/shared";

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
  dbSchema?: string;
};

export function mobileAppUrl(value = process.env.EXPO_PUBLIC_APP_URL) {
  const url = requireMobileEnvValue("EXPO_PUBLIC_APP_URL", value, {
    context: "mobile audio finalization",
    format: "url",
  });
  requireHttpsOutsideLoopback(
    "EXPO_PUBLIC_APP_URL",
    url,
    "mobile audio finalization",
  );
  return url.replace(/\/+$/, "");
}

export function supabaseEnv(
  input: MobileSupabaseEnvInput = readMobileSupabaseEnv(),
) {
  const url = requireMobileEnvValue("EXPO_PUBLIC_SUPABASE_URL", input.url, {
    context: "mobile Supabase client",
    format: "url",
  });
  requireHttpsOutsideLoopback(
    "EXPO_PUBLIC_SUPABASE_URL",
    url,
    "mobile Supabase client",
  );
  return {
    url,
    publishableKey: requireMobileEnvValue(
      "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      input.publishableKey,
      { context: "mobile Supabase client" },
    ),
    /** Schema holding Walkthru's tables (KAL-579). */
    dbSchema: parseSupabaseDbSchema(input.dbSchema),
  };
}

function readMobileSupabaseEnv(): MobileSupabaseEnvInput {
  return {
    url: process.env.EXPO_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    dbSchema: process.env.EXPO_PUBLIC_SUPABASE_DB_SCHEMA,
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

function requireHttpsOutsideLoopback(
  name: string,
  value: string,
  context: string,
) {
  const parsed = new URL(value);
  const isLoopback = parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "[::1]" ||
    parsed.hostname === "::1";
  if (parsed.protocol === "http:" && !isLoopback) {
    throw new MobileEnvValidationError(
      name,
      `${name} must use HTTPS outside loopback development for ${context}.`,
    );
  }
}
