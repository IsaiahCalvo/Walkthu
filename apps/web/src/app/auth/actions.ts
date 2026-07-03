"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { limitActionByIp } from "@/lib/rate-limit/server-action-rate-limit";

// Friendly message shown when an auth entry point trips its per-IP limit. Kept
// generic on purpose so it does not confirm whether an address exists.
const RATE_LIMIT_MESSAGE =
  "Too many attempts from your network. Please wait a little while and try again.";

// Conservative email shape check. Not RFC-exhaustive by design — it exists to
// reject obviously-invalid throwaway strings before we trigger a confirmation
// email (the signup path is what inflates the transactional bounce rate).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInAction(formData: FormData) {
  const gate = await limitActionByIp("auth-entry");
  if (!gate.allowed) {
    redirect(`/auth?error=${encodeURIComponent(RATE_LIMIT_MESSAGE)}`);
  }

  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect(`/auth?error=${encodeURIComponent(error.message)}`);
  }

  redirect("/");
}

export async function signUpAction(formData: FormData) {
  const gate = await limitActionByIp("auth-entry");
  if (!gate.allowed) {
    redirect(
      `/auth?view=create&error=${encodeURIComponent(RATE_LIMIT_MESSAGE)}`,
    );
  }

  const email = String(
    formData.get("username") ?? formData.get("email") ?? "",
  ).trim();
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("displayName") ?? "").trim();

  if (!EMAIL_PATTERN.test(email)) {
    redirect(
      `/auth?view=create&error=${encodeURIComponent("Enter a valid email address.")}`,
    );
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName || email.split("@")[0],
      },
    },
  });

  if (error) {
    redirect(`/auth?view=create&error=${encodeURIComponent(error.message)}`);
  }

  redirect("/?created=1");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth");
}
