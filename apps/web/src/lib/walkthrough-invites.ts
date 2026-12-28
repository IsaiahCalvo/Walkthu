// Share > Invite by email (#645). An invite is a `walkthrough_shares` row:
// one email, Viewer or Editor. The person opens the walk once they sign in
// with that email; the first open ties the invite to their account. An
// invite nobody has opened ends after 7 days (as in Survey); sending it again
// gives it 7 more. Once opened, access lasts until the owner removes it.

export type WalkthroughInviteRole = "viewer" | "editor";

export type WalkthroughInvite = {
  id: string;
  email: string;
  role: WalkthroughInviteRole;
  /** "joined" once the person has opened the walk signed in with the email;
   * "expired" when nobody opened it in time. */
  state: "invited" | "joined" | "expired";
  lastSentAt: string | null;
  sendCount: number;
  joinedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  /** When someone who joined last opened the walk. Left out when it couldn't be read. */
  lastOpenedAt?: string | null;
  /** The account that joined with it, and its name when it has one. */
  userId?: string | null;
  name?: string | null;
};

/** Who owns the walk, for the first row of Document access. Name and email are
 * known only when it is you; a teammate's walk says "Owner". */
export type WalkthroughOwner = { id: string; name: string | null; email: string | null; you: boolean; lastOpenedAt?: string | null };

export type WalkthroughInviteRow = {
  id: string;
  invitee_email: string;
  role: string;
  last_sent_at: string | null;
  send_count: number | null;
  accepted_at: string | null;
  expires_at?: string | null;
  created_at: string;
  invitee_user_id?: string | null;
};

export const INVITE_ROW_COLUMNS =
  "id, invitee_email, role, last_sent_at, send_count, accepted_at, expires_at, created_at, invitee_user_id";

/** An invite nobody has opened lasts this long from its last send. */
export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export function inviteExpiryFrom(now = Date.now()): string {
  return new Date(now + INVITE_LIFETIME_MS).toISOString();
}

/** The longest note an invite email carries, as in Survey (INVITE_MESSAGE_MAX). */
export const INVITE_MESSAGE_MAX = 500;

/** The note as it goes out: trimmed and no longer than Survey allows. */
export function cleanInviteMessage(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, INVITE_MESSAGE_MAX) : "";
}

/** A second email to the same person waits this long. */
export const RESEND_COOLDOWN_MS = 60_000;

export function normalizeInviteEmail(value: string): string {
  return value.trim().toLowerCase();
}

// Deliberately simple: one @, something on each side, a dot in the domain,
// no spaces. Survey's sender checks the address again.
export function isValidInviteEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isInviteRole(value: unknown): value is WalkthroughInviteRole {
  return value === "viewer" || value === "editor";
}

export function inviteFromRow(row: WalkthroughInviteRow, now = Date.now()): WalkthroughInvite {
  const expiresAt = row.expires_at ?? null;
  const ended = expiresAt !== null && Date.parse(expiresAt) <= now;
  return {
    id: row.id,
    email: row.invitee_email,
    role: row.role === "editor" ? "editor" : "viewer",
    state: row.accepted_at ? "joined" : ended ? "expired" : "invited",
    lastSentAt: row.last_sent_at,
    sendCount: row.send_count ?? 0,
    joinedAt: row.accepted_at,
    expiresAt,
    createdAt: row.created_at,
    ...(row.accepted_at && row.invitee_user_id ? { userId: row.invitee_user_id } : {}),
  };
}

/** "Opened 5 mins ago", in Survey's words (openedLabel in home/accessRows.js). */
export function openedLabel(iso: string | null | undefined, now = Date.now()): string {
  if (iso === undefined) return "Couldn't check";
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "Not opened yet";
  const count = (n: number, word: string) => `Opened ${n} ${word}${n === 1 ? "" : "s"} ago`;
  const mins = Math.floor(Math.max(0, now - ms) / 60_000);
  if (mins < 1) return "Opened just now";
  if (mins < 60) return count(mins, "min");
  const hours = Math.floor(mins / 60);
  if (hours < 24) return count(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days === 1) return "Opened yesterday";
  if (days < 30) return count(days, "day");
  return `Opened ${new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
}

export function resendWaitMs(lastSentAt: string | null, now = Date.now()): number {
  if (!lastSentAt) return 0;
  const sent = Date.parse(lastSentAt);
  if (!Number.isFinite(sent)) return 0;
  return Math.max(0, sent + RESEND_COOLDOWN_MS - now);
}

/** "Viewer" / "Editor", the words the email and the list use. */
export function inviteRoleLabel(role: WalkthroughInviteRole): string {
  return role === "editor" ? "Editor" : "Viewer";
}

/** The invite's status word, as in Survey's Share > Manage access:
 * "Active" once the person has opened the walk, "Pending" until then,
 * "Expired" when nobody opened it in time. */
export function inviteStatusWord(invite: WalkthroughInvite): "Active" | "Pending" | "Expired" {
  if (invite.state === "joined") return "Active";
  if (invite.state === "expired") return "Expired";
  return "Pending";
}

/** The words after the status: when a pending invite ends ("Expires Dec 15",
 * as in Survey), or what to do about one that ended. */
export function inviteStatusDetail(invite: WalkthroughInvite, now = Date.now()): string {
  if (invite.state === "joined") return "";
  if (invite.state === "expired") return "Resend it to give them 7 more days.";
  if (!invite.lastSentAt) return "Email not sent";
  return invite.expiresAt ? `Expires ${shortDate(invite.expiresAt, now)}` : "";
}

/** The whole line under an invite: "Active", "Pending · Expires Dec 15". */
export function inviteStatusLine(invite: WalkthroughInvite, now = Date.now()): string {
  const detail = inviteStatusDetail(invite, now);
  return detail ? `${inviteStatusWord(invite)} · ${detail}` : inviteStatusWord(invite);
}

// Survey's shortDate: "Dec 15", with the year only when it isn't this year.
export function shortDate(iso: string, now: number): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
