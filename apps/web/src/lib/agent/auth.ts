import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { accountPlanFromMetadata, billingPlanIdFromMetadata, type BillingPlanId, type AccountPlan } from "@/lib/account-plan";
import { getPublicSupabaseEnv } from "@/lib/env";
import { isBlockedFromNightly } from "@/lib/release-channel";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/utils/supabase/server";

export class AgentError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type AgentActor = {
  db: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
  credential: "session" | "jwt" | "shared";
  canWrite: boolean;
};

type SharedLink = {
  user_id: string | null;
  status: string;
  token_expires_at: string | null;
  scopes: string[];
};

export async function hashAgentToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function invalidCredentials(): never {
  throw new AgentError(401, "A valid Walkthru or Kal Voe bearer token is required.");
}

export async function authenticateAgent(request: Request, allowSession = false): Promise<AgentActor> {
  const header = request.headers.get("Authorization");
  const token = header?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (header !== null && !token) return invalidCredentials();

  let credential: AgentActor["credential"];
  let db: AgentActor["db"];
  let userResult;
  let canWrite = true;
  if (token?.startsWith("sat_")) {
    if (!/^sat_[0-9a-f]{64}$/.test(token)) return invalidCredentials();
    credential = "shared";
    db = createSupabaseAdminClient();
    const { data: link, error } = await db
      .schema("public")
      .from("agent_tokens")
      .select("user_id,status,token_expires_at,scopes")
      .eq("token_hash", await hashAgentToken(token))
      .eq("status", "approved")
      .gt("token_expires_at", new Date().toISOString())
      .maybeSingle<SharedLink>();
    if (error) throw new AgentError(503, "Kal Voe agent authentication is unavailable.");
    if (!link?.user_id || link.status !== "approved" || !link.token_expires_at ||
        !(Date.parse(link.token_expires_at) > Date.now()) ||
        !Array.isArray(link.scopes) || !link.scopes.includes("read")) {
      return invalidCredentials();
    }
    canWrite = link.scopes.includes("write");
    userResult = await db.auth.admin.getUserById(link.user_id);
  } else if (token) {
    credential = "jwt";
    const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Walkthru agent API");
    db = createSupabaseClient(url, publishableKey, {
      accessToken: async () => token,
      db: { schema: dbSchema },
    });
    // An accessToken client attaches the bearer to PostgREST, while a normal
    // Auth client checks that same JWT with Supabase Auth.
    userResult = await createSupabaseClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }).auth.getUser(token);
  } else {
    if (!allowSession || !isBrowserSessionRequest(request)) return invalidCredentials();
    credential = "session";
    db = await createClient();
    userResult = await db.auth.getUser();
  }

  const { data: { user }, error } = userResult;
  if (error || !user || user.is_anonymous || user.role !== "authenticated" ||
      (user.banned_until && Date.parse(user.banned_until) > Date.now())) {
    return invalidCredentials();
  }
  const accountPlan = accountPlanFromMetadata({}, user.email_confirmed_at ? user.email : null, process.env, user.app_metadata);
  if (isBlockedFromNightly({ email: user.email, accountPlan }, process.env)) {
    throw new AgentError(403, "This account does not have access to Walkthru Nightly.");
  }
  const billingPlanId = billingPlanIdFromMetadata({}, user.email_confirmed_at ? user.email : null, process.env, user.app_metadata);
  return { db, credential, userId: user.id, accountPlan, billingPlanId, canWrite };
}

export function isBrowserSessionRequest(request: Request) {
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  return request.headers.get("X-Walkthru-WebMCP") === "1" &&
    (site === null || site === "same-origin") &&
    (origin === null || origin === new URL(request.url).origin);
}
