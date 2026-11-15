// Which Postgres schema holds Walkthru's tables. "public" while Walkthru has
// its own Supabase project; "walkthru" once its data lives in Survey's project
// beside Survey's own public tables (KAL-579). Set per build:
// NEXT_PUBLIC_SUPABASE_DB_SCHEMA (web) and EXPO_PUBLIC_SUPABASE_DB_SCHEMA (phone).

export const DEFAULT_SUPABASE_DB_SCHEMA = "public";

export function parseSupabaseDbSchema(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_SUPABASE_DB_SCHEMA;
  const value = raw.trim();
  if (!value) return DEFAULT_SUPABASE_DB_SCHEMA;
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(value)) {
    throw new Error(`Invalid Supabase database schema name: ${JSON.stringify(value)}.`);
  }
  return value;
}

/** PostgREST headers that pick the schema for a raw REST call. */
export function supabaseSchemaHeaders(schema: string): Record<string, string> {
  return schema === DEFAULT_SUPABASE_DB_SCHEMA
    ? {}
    : { "Accept-Profile": schema, "Content-Profile": schema };
}
