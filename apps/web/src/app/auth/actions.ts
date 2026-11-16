"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  authCallbackUrl,
  enabledOAuthProviders,
  isOAuthProvider,
  requestOrigin,
} from "@/lib/auth-redirect";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { createClient } from "@/utils/supabase/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_EMAIL_MESSAGE = "Enter a valid email address.";
const SIGN_IN_ERROR_MESSAGE = "Email or password is incorrect.";
const SIGN_UP_RESULT_MESSAGE =
  "Account request received. Check your email if confirmation is required, then sign in.";
const RESET_REQUEST_MESSAGE =
  "If that email has an account, a reset link is on its way. Check your inbox.";
const OAUTH_FAILED_MESSAGE = "That sign-in option is not available right now.";
const PASSWORD_TOO_SHORT_MESSAGE = "Use at least 8 characters.";
const PASSWORD_MISMATCH_MESSAGE = "The two passwords do not match.";
const PASSWORD_UPDATE_FAILED_MESSAGE =
  "Could not save the new password. Open the reset link again, or pick a different password.";
const UPDATE_PASSWORD_PATH = "/auth/update-password";

export async function signInAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");

  if (!EMAIL_PATTERN.test(email)) {
    redirect(`/auth?error=${encodeURIComponent(SIGN_IN_ERROR_MESSAGE)}`);
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect(`/auth?error=${encodeURIComponent(SIGN_IN_ERROR_MESSAGE)}`);
  }

  redirect("/");
}

export async function signUpAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("displayName") ?? "").trim();

  if (!EMAIL_PATTERN.test(email)) {
    redirect(
      `/auth?view=create&error=${encodeURIComponent(INVALID_EMAIL_MESSAGE)}`,
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    redirect(
      `/auth?view=create&error=${encodeURIComponent(PASSWORD_TOO_SHORT_MESSAGE)}`,
    );
  }

  const supabase = await createClient();

  try {
    const { data } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: authCallbackUrl(requestOrigin(await headers())),
        data: {
          display_name: displayName || email.split("@")[0],
        },
      },
    });
    if (data.session) {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch {
    // Keep provider/network failures externally identical to accepted signup
    // requests so the action cannot be used to enumerate registered emails.
  }

  redirect(`/auth?error=${encodeURIComponent(SIGN_UP_RESULT_MESSAGE)}`);
}

export async function requestPasswordResetAction(formData: FormData) {
  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();

  if (!EMAIL_PATTERN.test(email)) {
    redirect(
      `/auth?view=forgot&error=${encodeURIComponent(INVALID_EMAIL_MESSAGE)}`,
    );
  }

  try {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authCallbackUrl(
        requestOrigin(await headers()),
        UPDATE_PASSWORD_PATH,
      ),
    });
  } catch {
    // Same answer whether or not the email has an account, so the form cannot
    // be used to find out who has signed up.
  }

  redirect(`/auth?error=${encodeURIComponent(RESET_REQUEST_MESSAGE)}`);
}

export async function updatePasswordAction(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  if (password.length < MIN_PASSWORD_LENGTH) {
    redirect(
      `${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(PASSWORD_TOO_SHORT_MESSAGE)}`,
    );
  }
  if (password !== confirm) {
    redirect(
      `${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(PASSWORD_MISMATCH_MESSAGE)}`,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(
      `${UPDATE_PASSWORD_PATH}?error=${encodeURIComponent(PASSWORD_UPDATE_FAILED_MESSAGE)}`,
    );
  }

  redirect("/");
}

export async function signInWithOAuthAction(formData: FormData) {
  const provider = formData.get("provider");
  if (!isOAuthProvider(provider) || !enabledOAuthProviders().includes(provider)) {
    redirect(`/auth?error=${encodeURIComponent(OAUTH_FAILED_MESSAGE)}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: authCallbackUrl(requestOrigin(await headers())),
      // Supabase needs Microsoft's email scope to make the account.
      ...(provider === "azure" ? { scopes: "email" } : {}),
      // Always let people pick which account, same as Survey.
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data?.url) {
    redirect(`/auth?error=${encodeURIComponent(OAUTH_FAILED_MESSAGE)}`);
  }

  redirect(data.url);
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth");
}
