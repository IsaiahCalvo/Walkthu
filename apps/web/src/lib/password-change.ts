/** Survey's words for the Change password block (AccountSettings.jsx), KAL-1001. */
export type PasswordChangeInput = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

export const PASSWORD_CHANGE_FAILED = "Could not change your password. Try again.";
export const CURRENT_PASSWORD_WRONG = "Current password is incorrect";
export const HUMAN_CHECK_NEEDED = "Please complete the security check below, then try again.";

/** Why these three boxes can't be saved yet, or null. Survey's order and words. */
export function passwordChangeProblem(input: PasswordChangeInput, meetsRules: (password: string) => boolean): string | null {
  if (!input.currentPassword) return "Please enter your current password to change your password";
  if (!input.newPassword) return "Please enter a new password";
  if (input.newPassword !== input.confirmPassword) return "New passwords do not match";
  if (!meetsRules(input.newPassword)) return "Password does not meet requirements";
  if (input.newPassword === input.currentPassword) return "Your new password must be different from your current password";
  return null;
}

/** Asked again right after the current password: the database lets a new one in
 * only for two minutes after the person's own session asked (Survey's
 * migration 20261022020200, begin_auth_change). An agent's session is refused. */
type AuthChangeClient = {
  schema: (name: string) => {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
  };
};

/** With two-step sign-in on, the server takes off Google or Microsoft only after
 * the finished sign-in says so (KAL-1086). It decides, so a failure here is its to tell. */
export async function askToChangeSignIns(supabase: unknown): Promise<void> {
  try { await (supabase as AuthChangeClient).schema("public").rpc("begin_auth_change", { p_action: "identity" }); } catch { /* the change itself says what is wrong */ }
}

export async function askToChangePassword(supabase: unknown): Promise<unknown> {
  const { error } = await (supabase as AuthChangeClient).schema("public").rpc("begin_auth_change", { p_action: "password" });
  // A database without that rule (a local one) has no such function, and needs none.
  const code = (error as { code?: unknown } | null)?.code;
  return code === "PGRST202" || code === "42883" ? null : error ?? null;
}
