import "server-only";

import { getPublicSupabaseEnv } from "@/lib/env";

export type AccountDeletionResult =
  | { ok: true }
  | { ok: false; reason: string };

const FAILURE_REASON =
  "Couldn’t delete account. Try again or contact support.";

/**
 * Deletes the person's Kal Voe account through the suite's one deletion, the
 * `delete-account` function in the shared Supabase project (its code is in
 * Survey's repo). It ends any paid plan first, hands shared Companies on, then
 * removes the rows and files of all three apps and the sign-in. Walkthru's own
 * deletion only knew Walkthru's files, so a paid plan kept charging and Survey
 * and Plot files stayed behind (KAL-884).
 *
 * The token must be the person's own: the function deletes whoever it names.
 */
export async function deleteSuiteAccount(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AccountDeletionResult> {
  try {
    const { url, publishableKey } = getPublicSupabaseEnv("Account deletion");
    const response = await fetchImpl(new URL("/functions/v1/delete-account", url), {
      method: "POST",
      // Not "error": Cloudflare refuses the whole call for it, and nobody could
      // delete their account. A redirect is not ok, so it reads as refused.
      redirect: "manual",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    const body = (await response.json().catch(() => null)) as
      | { deleted?: unknown; error?: unknown }
      | null;
    if (response.ok && body?.deleted === true) return { ok: true };
    console.error("[account-deletion] refused", { status: response.status });
    // 503, and 409 for the only owner of a company, mean nothing was removed yet, and say why in words for the person.
    const reason = (response.status === 503 || response.status === 409) && typeof body?.error === "string" ? body.error : FAILURE_REASON;
    return { ok: false, reason };
  } catch (error) {
    console.error("[account-deletion] failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, reason: FAILURE_REASON };
  }
}
