"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_EMAIL_MESSAGE = "Enter a valid email address.";
const SIGN_IN_ERROR_MESSAGE = "Email or password is incorrect.";
const SIGN_UP_RESULT_MESSAGE =
  "Account request received. Check your email if confirmation is required, then sign in.";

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

  const supabase = await createClient();

  try {
    const { data } = await supabase.auth.signUp({
      email,
      password,
      options: {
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

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth");
}
