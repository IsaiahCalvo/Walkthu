"use server";

import { headers } from "next/headers";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/auth";
import { authCallbackUrl, requestOrigin } from "@/lib/auth-redirect";
import { AUTH_REQUEST_TIMEOUT_MS, createTimeoutFetch } from "@/lib/auth-errors";
import { getPublicSupabaseEnv } from "@/lib/env";
import {
  askToChangePassword,
  CURRENT_PASSWORD_WRONG,
  HUMAN_CHECK_FAILED,
  PASSWORD_CHANGE_FAILED,
  passwordChangeProblem,
  type PasswordChangeInput,
} from "@/lib/password-change";
import { passwordMeetsRules } from "@/lib/password-rules";
import { createClient } from "@/utils/supabase/server";

export type PasswordActionResult = { ok: true; emailed?: boolean } | { ok: false; reason: string };

const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;
const captchaOf = (token: unknown) => (typeof token === "string" && token.trim() ? { captchaToken: token.trim() } : {});

/**
 * Settings > Edit profile > Change password, as Survey does it: a live session
 * alone must not be enough, so the current password is checked first.
 */
export async function changePasswordAction(
  raw: PasswordChangeInput & { captchaToken?: string | null },
): Promise<PasswordActionResult> {
  const user = await requireUser();
  const input: PasswordChangeInput = {
    currentPassword: String(raw?.currentPassword ?? ""),
    newPassword: String(raw?.newPassword ?? ""),
    confirmPassword: String(raw?.confirmPassword ?? ""),
  };
  const supabase = await createClient({ timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
  const { data } = await supabase.auth.getUser();
  const email = data?.user?.id === user.id ? data.user.email : undefined;
  if (!email) return { ok: false, reason: "Sign in again, then change your password." };
  const problem = passwordChangeProblem(input, (password) =>
    passwordMeetsRules(password, { email, name: user.displayName ?? "" }));
  if (problem) return { ok: false, reason: problem };

  try {
    // A client of its own, so a wrong password never touches this session.
    const { url, publishableKey } = getPublicSupabaseEnv("Change password");
    const check = createSupabaseClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: createTimeoutFetch(AUTH_REQUEST_TIMEOUT_MS) },
    });
    const { error: wrong } = await check.auth.signInWithPassword({
      email,
      password: input.currentPassword,
      options: captchaOf(raw?.captchaToken),
    });
    if (wrong) {
      const code = codeOf(wrong);
      return {
        ok: false,
        reason: code === "captcha_failed" ? HUMAN_CHECK_FAILED
          : code === "invalid_credentials" ? CURRENT_PASSWORD_WRONG
            : "Could not verify your current password. Try again.",
      };
    }
    await check.auth.signOut({ scope: "local" }).catch(() => undefined);

    if (await askToChangePassword(supabase)) return { ok: false, reason: PASSWORD_CHANGE_FAILED };
    const { error } = await supabase.auth.updateUser({
      password: input.newPassword,
      current_password: input.currentPassword,
    });
    if (error) {
      return {
        ok: false,
        reason: codeOf(error) === "weak_password"
          ? "That password is too easy to guess, or has shown up in a data leak. Pick another one."
          : PASSWORD_CHANGE_FAILED,
      };
    }
  } catch {
    return { ok: false, reason: PASSWORD_CHANGE_FAILED };
  }
  return { ok: true, emailed: await sendChangeNotice(supabase) };
}

/** Survey's security mail after a change. The change stands without it. */
async function sendChangeNotice(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    const { url, publishableKey } = getPublicSupabaseEnv("Password change notice");
    const response = await createTimeoutFetch(5_000)(new URL("/functions/v1/send-profile-change-notification", url), {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${data.session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ changedFields: ["password"] }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** "Forgot your current password? Email me a reset link": to the account's own email only. */
export async function sendOwnPasswordResetAction(raw?: { captchaToken?: string | null }): Promise<PasswordActionResult> {
  const user = await requireUser();
  if (!user.email) return { ok: false, reason: "No email on file to send a reset link to." };
  try {
    const supabase = await createClient({ timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      ...captchaOf(raw?.captchaToken),
      redirectTo: authCallbackUrl(requestOrigin(await headers()), "/auth/update-password"),
    });
    if (error) {
      return {
        ok: false,
        reason: codeOf(error) === "captcha_failed" ? HUMAN_CHECK_FAILED
          : codeOf(error) === "over_email_send_rate_limit" ? "A link was sent a moment ago. Wait a minute, then try again."
            : "Could not send a reset link. Please try again.",
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Could not send a reset link. Please try again." };
  }
}
