import "server-only";

import { createClient } from "@supabase/supabase-js";
import { AUTH_REQUEST_TIMEOUT_MS, createTimeoutFetch } from "@/lib/auth-errors";
import { authCallbackUrl } from "@/lib/auth-redirect";
import { getPublicSupabaseEnv } from "@/lib/env";

export const UPDATE_PASSWORD_PATH = "/auth/update-password";

/**
 * Mails a password reset link that opens on any device: asked for on a
 * computer, opened from the mail on a phone. The app's own client would tie
 * the link to this browser by a secret in its cookies (PKCE). This one doesn't,
 * so the link comes back with the sign-in after the "#" (openResetLinkAction).
 */
export function sendResetLink(email: string, origin: string, captcha: { captchaToken?: string }) {
  const { url, publishableKey } = getPublicSupabaseEnv("Password reset");
  return createClient(url, publishableKey, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: createTimeoutFetch(AUTH_REQUEST_TIMEOUT_MS) },
  }).auth.resetPasswordForEmail(email, {
    ...captcha,
    redirectTo: authCallbackUrl(origin, UPDATE_PASSWORD_PATH),
  });
}
