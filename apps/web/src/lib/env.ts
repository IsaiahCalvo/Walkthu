import { parseSupabaseDbSchema } from "@walkthrough/shared";

export class EnvValidationError extends Error {
  readonly envName: string;

  constructor(envName: string, message: string) {
    super(message);
    this.name = "EnvValidationError";
    this.envName = envName;
  }
}

export type EnvFormat = "url";

type RequireEnvValueOptions = {
  context: string;
  format?: EnvFormat;
};

export function requireEnvValue(
  envName: string,
  value: string | undefined,
  options: RequireEnvValueOptions,
) {
  const trimmed = value?.trim();

  if (!trimmed) {
    throw new EnvValidationError(
      envName,
      `${envName} is required for ${options.context}. Set ${envName} in apps/web/.env.local or the deployment environment.`,
    );
  }

  if (options.format === "url" && !isHttpUrl(trimmed)) {
    throw new EnvValidationError(
      envName,
      `${envName} must be a valid http(s) URL for ${options.context}.`,
    );
  }

  return trimmed;
}

export type OptionalEnvValue =
  | {
      configured: true;
      value: string;
      missing: [];
      reason: null;
    }
  | {
      configured: false;
      value: null;
      missing: [string];
      reason: string;
    };

export function optionalEnvValue(
  envName: string,
  value: string | undefined,
  options: RequireEnvValueOptions,
): OptionalEnvValue {
  const trimmed = value?.trim();

  if (!trimmed) {
    return {
      configured: false,
      value: null,
      missing: [envName],
      reason: `${envName} is not configured for ${options.context}.`,
    };
  }

  if (options.format === "url" && !isHttpUrl(trimmed)) {
    throw new EnvValidationError(
      envName,
      `${envName} must be a valid http(s) URL for ${options.context}.`,
    );
  }

  return {
    configured: true,
    value: trimmed,
    missing: [],
    reason: null,
  };
}

export type PublicSupabaseEnv = {
  url: string;
  publishableKey: string;
  /** Schema holding Walkthru's tables (KAL-579). */
  dbSchema: string;
};

type PublicSupabaseEnvInput = {
  url?: string;
  publishableKey?: string;
  dbSchema?: string;
};

export function getPublicSupabaseEnv(
  context = "Supabase",
  input: PublicSupabaseEnvInput = readPublicSupabaseEnv(),
): PublicSupabaseEnv {
  return {
    url: requireEnvValue("NEXT_PUBLIC_SUPABASE_URL", input.url, {
      context,
      format: "url",
    }),
    publishableKey: requireEnvValue(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      input.publishableKey,
      { context },
    ),
    dbSchema: parseSupabaseDbSchema(input.dbSchema),
  };
}

function readPublicSupabaseEnv(): PublicSupabaseEnvInput {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    dbSchema: process.env.NEXT_PUBLIC_SUPABASE_DB_SCHEMA,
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
