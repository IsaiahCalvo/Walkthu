import "server-only";

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseSupabaseDbSchema } from "@walkthrough/shared";
import { withSecondStep } from "@/lib/supabase/second-step";

function readDevRootEnv(name: string) {
  if (process.env.NODE_ENV === "production") return undefined;
  if (typeof process.cwd !== "function") return undefined;

  let cwd: string;
  try {
    cwd = process.cwd();
  } catch {
    return undefined;
  }

  const candidates = [
    path.resolve(cwd, ".env.local"),
    path.resolve(cwd, "../../.env.local"),
    path.resolve(cwd, "../.env.local"),
  ];

  for (const filePath of candidates) {
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      const line = raw
        .split(/\r?\n/)
        .find((entry) => entry.startsWith(`${name}=`));
      if (!line) continue;
      return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
    } catch {
      // Ignore missing local env files.
    }
  }

  return undefined;
}

export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? readDevRootEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? readDevRootEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) {
    throw new Error("Supabase admin credentials are not configured.");
  }
  const client = createClient(url, serviceRoleKey, {
    db: {
      schema: parseSupabaseDbSchema(
        process.env.NEXT_PUBLIC_SUPABASE_DB_SCHEMA ??
          readDevRootEnv("NEXT_PUBLIC_SUPABASE_DB_SCHEMA"),
      ),
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  // The phone app's routes ask it who a key belongs to: nobody, before the code.
  withSecondStep(client.auth);
  return client;
}
