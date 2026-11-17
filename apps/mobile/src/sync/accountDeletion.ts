import { mobileAppUrl } from "@/lib/env";

const DEFAULT_TIMEOUT_MS = 30_000;

export type MobileAccountDeletionResult = { ok: true } | { ok: false; reason: string };

/**
 * Deletes the signed-in suite account through the web app (the same deletion
 * as the web's Settings). The person must have typed their own email.
 */
export async function deleteMobileAccount(
  input: { accessToken: string; confirmation: string },
  options: { appUrl?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<MobileAccountDeletionResult> {
  const baseUrl = (options.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await (options.fetchImpl ?? fetch)(`${baseUrl}/api/account`, {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${input.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirmation: input.confirmation }),
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => null)) as { ok?: unknown; reason?: unknown } | null;
    if (response.ok && body?.ok === true) return { ok: true };
    return {
      ok: false,
      reason:
        typeof body?.reason === "string" && body.reason.trim()
          ? body.reason
          : "Couldn't delete the account. Try again.",
    };
  } catch {
    return { ok: false, reason: "Couldn't reach the server. Check the connection and try again." };
  } finally {
    clearTimeout(timeout);
  }
}

/** True once the typed text is the account's own email (case and spaces ignored). */
export function confirmsAccountEmail(typed: string, email: string | null | undefined) {
  const want = email?.trim().toLowerCase() ?? "";
  return want.length > 0 && typed.trim().toLowerCase() === want;
}
