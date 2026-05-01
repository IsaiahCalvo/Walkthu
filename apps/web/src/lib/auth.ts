import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  parseUserPreferences,
  type UserPreferences,
} from "@/lib/user-preferences";

export type CurrentUser = {
  id: string;
  email: string | null;
  // Pulled from the JWT's `user_metadata.display_name` claim — no extra DB
  // round-trip. May be `null` until the user saves a display name in Settings.
  displayName: string | null;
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
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : null;

  return {
    id: data.claims.sub,
    email: typeof emailClaim === "string" ? emailClaim : null,
    displayName,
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
  const displayName =
    typeof meta.display_name === "string" ? meta.display_name : null;
  const preferences = parseUserPreferences(meta.preferences);
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    displayName,
    preferences,
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/auth");
  }

  return user;
}
