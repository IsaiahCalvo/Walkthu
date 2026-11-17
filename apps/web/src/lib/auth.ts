import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth-redirect";
import { createClient } from "@/utils/supabase/server";
import {
  parseUserPreferences,
  type UserPreferences,
} from "@/lib/user-preferences";
import {
  accountPlanFromMetadata,
  billingPlanIdFromMetadata,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";

export type CurrentUser = {
  id: string;
  email: string | null;
  // Pulled from the JWT's `user_metadata.display_name` claim — no extra DB
  // round-trip. May be `null` until the user saves a display name in Settings.
  displayName: string | null;
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
  preferences: UserPreferences;
  /** An anonymous session from a guest edit link (is_anonymous in the JWT). */
  isGuest?: boolean;
};

export type CurrentUserProfile = CurrentUser & {
  preferences: UserPreferences;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    return null;
  }

  const claims = data.claims as Record<string, unknown>;
  const emailClaim = claims.email;
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (claims.app_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : null;
  const email = typeof emailClaim === "string" ? emailClaim : null;

  return {
    id: data.claims.sub,
    email,
    displayName,
    preferences: parseUserPreferences(meta.preferences),
    accountPlan: accountPlanFromMetadata(meta, email, process.env, appMeta),
    billingPlanId: billingPlanIdFromMetadata(meta, email, process.env, appMeta),
    isGuest: claims.is_anonymous === true,
  };
}

// Reads `user_metadata.display_name` and `user_metadata.preferences` off
// `auth.getUser()`. Costs one extra network round-trip vs `getClaims()`, so
// it's only used by Settings — `getCurrentUser` stays cheap for routes.
export async function getCurrentUserProfile(): Promise<CurrentUserProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) return null;
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : null;
  const preferences = parseUserPreferences(meta.preferences);
  const email = data.user.email ?? null;
  return {
    id: data.user.id,
    email,
    displayName,
    preferences,
    accountPlan: accountPlanFromMetadata(meta, email, process.env, appMeta),
    billingPlanId: billingPlanIdFromMetadata(meta, email, process.env, appMeta),
  };
}

/** The signed-in user, or a trip to sign-in. `returnTo` is the page to come
 * back to after signing in (a walkthrough link opened while signed out). */
export async function requireUser(returnTo?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();

  if (!user) {
    const next = safeNextPath(returnTo);
    redirect(next === "/" ? "/auth" : `/auth?next=${encodeURIComponent(next)}`);
  }

  return user;
}
