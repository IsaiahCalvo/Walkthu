import { redirect } from "next/navigation";
import {
  isSessionRejectedError,
  SESSION_CHECK_TIMEOUT_MS,
  SESSION_CHECK_UNAVAILABLE_MESSAGE,
  withAuthTimeout,
} from "@/lib/auth-errors";
import { safeNextPath } from "@/lib/auth-redirect";
import { getRequestContext } from "@/lib/web-runtime/request-context";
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

export type CurrentUserResult = {
  user: CurrentUser | null;
  /** True when the check itself failed, so nobody knows if they are signed in. */
  transientError: boolean;
};

export async function getCurrentUserResult(): Promise<CurrentUserResult> {
  const supabase = await createClient({ timeoutMs: SESSION_CHECK_TIMEOUT_MS });
  let data: { claims?: Record<string, unknown> } | null = null;
  let error: unknown = null;

  try {
    const response = await withAuthTimeout(
      supabase.auth.getClaims(),
      SESSION_CHECK_TIMEOUT_MS,
    );
    data = response.data as { claims?: Record<string, unknown> } | null;
    error = response.error;
  } catch (thrown) {
    error = thrown;
  }

  if (error || !data?.claims?.sub) {
    const transientError = Boolean(error && !isSessionRejectedError(error));
    if (transientError) {
      console.warn("[auth:session-check-unavailable]", {
        name: (error as { name?: unknown }).name,
        message: (error as { message?: unknown }).message,
      });
      const context = getRequestContext();
      if (context) context.sessionCheckUnavailable = true;
    }
    return { user: null, transientError };
  }

  const claims = data.claims;
  const emailClaim = claims.email;
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (claims.app_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : null;
  const email = typeof emailClaim === "string" ? emailClaim : null;

  return {
    user: {
      id: String(claims.sub),
      email,
      displayName,
      preferences: parseUserPreferences(meta.preferences),
      accountPlan: accountPlanFromMetadata(meta, email, process.env, appMeta),
      billingPlanId: billingPlanIdFromMetadata(meta, email, process.env, appMeta),
      isGuest: claims.is_anonymous === true,
    },
    transientError: false,
  };
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const { user } = await getCurrentUserResult();
  return user;
}

// Reads `user_metadata.display_name` and `user_metadata.preferences` off
// `auth.getUser()`. Costs one extra network round-trip vs `getClaims()`, so
// it's only used by Settings — `getCurrentUser` stays cheap for routes.
export async function getCurrentUserProfile(): Promise<CurrentUserProfile | null> {
  const supabase = await createClient({ timeoutMs: SESSION_CHECK_TIMEOUT_MS });
  try {
    const { data, error } = await withAuthTimeout(
      supabase.auth.getUser(),
      SESSION_CHECK_TIMEOUT_MS,
    );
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
  } catch {
    return null;
  }
}

/** The signed-in user, or a trip to sign-in. `returnTo` is the page to come
 * back to after signing in (a walkthrough link opened while signed out). */
export async function requireUser(returnTo?: string): Promise<CurrentUser> {
  const { user, transientError } = await getCurrentUserResult();

  if (!user) {
    const next = safeNextPath(returnTo);
    const params = new URLSearchParams();
    if (transientError) {
      params.set("error", SESSION_CHECK_UNAVAILABLE_MESSAGE);
    }
    if (next !== "/") {
      params.set("next", next);
    }
    const query = params.toString();
    redirect(query ? `/auth?${query}` : "/auth");
  }

  return user;
}
