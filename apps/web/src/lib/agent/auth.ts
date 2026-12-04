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
  credential: "session" | "jwt" | "shared" | "shared-jwt";
  canWrite: boolean;
};

type SharedLink = {
  user_id: string | null;
  status: string;
  token_expires_at: string | null;
  scopes: string[];
  allowed_apps?: string[] | null;
};

export async function hashAgentToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function invalidCredentials(): never {
  throw new AgentError(401, "A valid Walkthru or Kal Voe bearer token is required.");
}

async function authenticateUserJwt(token: string) {
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Walkthru agent API");
  const userResult = await createSupabaseClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth.getUser(token);
  const db = createSupabaseClient(url, publishableKey, {
    accessToken: async () => token,
    db: { schema: dbSchema },
  });
  return { db, userResult };
}

async function exchangeSharedToken(token: string): Promise<string | null> {
  const url = process.env.KALVOE_AGENT_AUTH_URL;
  if (!url && (process.env.NODE_ENV === "test" || process.env.NODE_ENV === "development")) return null;
  const key = process.env.KALVOE_SUITE_KEY;
  if (!url || !key) throw new AgentError(503, "Kal Voe agent authentication is unavailable.");

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-kalvoe-suite-key": key },
      body: JSON.stringify({ action: "exchange", token, app: "walkthru" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const { user_jwt: jwt } = await response.json();
      if (typeof jwt === "string" && jwt) return jwt;
    }
  } catch {
    // Fail closed if an exchange was configured but could not complete.
  }
  throw new AgentError(503, "Kal Voe agent authentication is unavailable.");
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
    const admin = createSupabaseAdminClient();
    const { data: link, error } = await admin
      .schema("public")
      .from("agent_tokens")
      // Older issuer schemas lack allowed_apps. A wildcard permits both schemas.
      .select("*")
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
    if (link.allowed_apps != null &&
        (!Array.isArray(link.allowed_apps) || !link.allowed_apps.includes("walkthru"))) {
      throw new AgentError(403, "invalid_audience");
    }
    canWrite = link.scopes.includes("write");
    const userJwt = await exchangeSharedToken(token);
    if (userJwt) {
      credential = "shared-jwt";
      ({ db, userResult } = await authenticateUserJwt(userJwt));
      if (userResult.data.user?.id !== link.user_id) return invalidCredentials();
    } else {
      db = admin;
      userResult = await admin.auth.admin.getUserById(link.user_id);
    }
  } else if (token) {
    credential = "jwt";
    ({ db, userResult } = await authenticateUserJwt(token));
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
