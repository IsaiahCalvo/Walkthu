import { isAuthRetryableFetchError, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { provenFactors } from "../vendor/survey-home/secondStep.js";
import { waitingSignIn } from "./supabase/second-step";

// Finishing a sign-in with the code from the authenticator app, or with the one
// code for a lost phone (KAL-1086). Survey's rules and words (AuthContext.jsx,
// authFlow.js). The phone app uses this file too, so its imports are relative.

type Client = Pick<SupabaseClient, "auth" | "functions"> & {
  // Each app's client names its own schema, and only the call matters here.
  schema: (name: "public") => unknown;
};

/** Read afresh for each try: a key lasts an hour, and the card can stand open longer. */
async function stillWaiting(client: Client): Promise<Session> {
  const waiting = await waitingSignIn(client.auth);
  if (!waiting) throw Object.assign(new Error("This sign-in has ended."), { code: "sign_in_ended" });
  return waiting;
}

/** An account can have more than one authenticator app. */
export async function proveSecondStep(client: Client, code: string): Promise<void> {
  const waiting = await stillWaiting(client);
  let failure: unknown = null;
  for (const factor of provenFactors(waiting.user)) {
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (!error) return;
    failure = error;
    if (error.code !== "mfa_verification_failed") break;
  }
  throw failure ?? new Error("This account has no authenticator app.");
}

type RecoveryCall = {
  rpc: (name: string, args: { p_code: string }) => {
    setHeader: (name: string, value: string) => PromiseLike<{ data: unknown; error: unknown }>;
  };
};

/** The one code for a lost phone. It turns the second step off. */
export async function enterRecoveryCode(client: Client, code: string): Promise<void> {
  const waiting = await stillWaiting(client);
  // Named by hand: the client itself sends nothing as someone who is not in yet.
  const { data, error } = await (client.schema("public") as RecoveryCall)
    .rpc("use_recovery_code", { p_code: code })
    .setHeader("Authorization", `Bearer ${waiting.access_token}`);
  if (error) throw error;
  if (data !== "ok") {
    throw Object.assign(new Error(String(data)), { code: data === "wait" ? "recovery_code_wait" : "recovery_code_wrong" });
  }
  const renewed = await client.auth.refreshSession();
  if (renewed.error) throw renewed.error;
  client.functions
    .invoke("send-profile-change-notification", { body: { changedFields: ["second_step"] } })
    .catch(() => {});
}

export function secondStepErrorMessage(error: unknown): string {
  const { code = "", status, name = "", message = "" } = (error ?? {}) as { code?: string; status?: number; name?: string; message?: string };
  if (code === "mfa_verification_failed") return "That code isn't right. Enter the newest one your app shows.";
  if (code === "recovery_code_wrong") return "That recovery code isn't right. Check it and try again.";
  if (code === "recovery_code_wait") return "Too many wrong codes. Try again in an hour.";
  if (code === "sign_in_ended") return "This sign-in has ended. Choose Use another account, then sign in again.";
  if (code === "over_request_rate_limit" || status === 429) return "Too many tries. Wait a few minutes, then try again.";
  if (isAuthRetryableFetchError(error) || /timeout|abort/i.test(name)
    || /failed to fetch|fetch failed|load failed|network ?error|network request failed|\btimed? ?out\b/i.test(message)) {
    return "Couldn't reach the sign-in server. Check your connection and try again.";
  }
  return "Something went wrong on our side. Please try again.";
}
