// The optional password on a guest link, as Survey's (KAL-401). Browser-safe;
// the database checks it and counts wrong tries.

export const LINK_PASSWORD_MIN = 4;
export const LINK_PASSWORD_MAX = 128;

export type LinkPasswordStatus = "ok" | "password" | "wrong" | "locked";

export function isLinkPasswordStatus(value: unknown): value is LinkPasswordStatus {
  return value === "ok" || value === "password" || value === "wrong" || value === "locked";
}

/** What the person opening the link reads. Being asked is not an error. */
export function linkPasswordMessage(status: Exclude<LinkPasswordStatus, "ok">): string | null {
  if (status === "wrong") return "That password is not right. Try again.";
  return status === "locked" ? "Too many attempts. Try again later." : null;
}

/** The typed password, or null for none; only spaces is none. */
export function typedLinkPassword(value: string): string | null {
  return value.trim() ? value : null;
}

/** The database does not have this function yet, so no link has a password. */
export function isMissingFunction(error: { code?: string } | null | undefined): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}
