// Guest edit links (Nightly, flag "guest-edit-links"), after Survey's guest
// links. Browser-safe helpers; the database functions do the real checks.
//
// The secret rides in the address's #fragment (/guest#token=<secret>), so it never
// reaches a server log or a Referer header.

export const GUEST_LINK_PATH = "/guest";
export const GUEST_NAME_MAX = 60;
export const DEFAULT_GUEST_LINK_EXPIRY = "1 day";

/** How long a link works. The database knows exactly these words. */
export const GUEST_LINK_EXPIRY_CHOICES = [
  "4 hours",
  "1 day",
  "1 week",
  "1 month",
  "2 months",
  "6 months",
] as const;
export type GuestLinkExpiry = (typeof GUEST_LINK_EXPIRY_CHOICES)[number];

export function isGuestLinkExpiry(value: unknown): value is GuestLinkExpiry {
  return (GUEST_LINK_EXPIRY_CHOICES as readonly unknown[]).includes(value);
}

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isGuestLinkToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function guestLinkUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${GUEST_LINK_PATH}#token=${token}`;
}

/** The secret from a page address's #fragment, or null. */
export function guestTokenFromHash(hash: string | null | undefined): string | null {
  const value = (hash ?? "").replace(/^#?(?:token=)?/, "").trim().toLowerCase();
  return isGuestLinkToken(value) ? value : null;
}

export function readGuestLink(location: URL, history: Pick<History, "replaceState">) {
  const fragmentToken = guestTokenFromHash(location.hash);
  if (!location.searchParams.has("token")) return fragmentToken;

  const token = fragmentToken ?? guestTokenFromHash(location.searchParams.get("token"));
  location.searchParams.delete("token");
  if (token) location.hash = `token=${token}`;
  history.replaceState(null, "", location);
  return token;
}

/** A name others will see: no control characters, trimmed, 1 to 60 long. */
export function cleanGuestName(raw: string | null | undefined): string {
  return (raw ?? "")
    // eslint-disable-next-line no-control-regex -- control characters are matched on purpose.
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, GUEST_NAME_MAX)
    .trim();
}

export type GuestEditLinkRecord = {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  useCount: number;
  guests: string[];
  hasPassword?: boolean;
};

export function isGuestLinkLive(link: Pick<GuestEditLinkRecord, "revokedAt" | "expiresAt">, now = Date.now()) {
  return link.revokedAt === null && Date.parse(link.expiresAt) > now;
}
