// Share > Invite by email (#645). An invite is a `walkthrough_shares` row:
// one email, Viewer or Editor. The person opens the walk once they sign in
// with that email; the first open ties the invite to their account.

export type WalkthroughInviteRole = "viewer" | "editor";

export type WalkthroughInvite = {
  id: string;
  email: string;
  role: WalkthroughInviteRole;
  /** "joined" once the person has opened the walk signed in with the email. */
  state: "invited" | "joined";
  lastSentAt: string | null;
  sendCount: number;
  joinedAt: string | null;
  createdAt: string;
};

export type WalkthroughInviteRow = {
  id: string;
  invitee_email: string;
  role: string;
  last_sent_at: string | null;
  send_count: number | null;
  accepted_at: string | null;
  created_at: string;
};

export const INVITE_ROW_COLUMNS =
  "id, invitee_email, role, last_sent_at, send_count, accepted_at, created_at";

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

export function inviteFromRow(row: WalkthroughInviteRow): WalkthroughInvite {
  return {
    id: row.id,
    email: row.invitee_email,
    role: row.role === "editor" ? "editor" : "viewer",
    state: row.accepted_at ? "joined" : "invited",
    lastSentAt: row.last_sent_at,
    sendCount: row.send_count ?? 0,
    joinedAt: row.accepted_at,
    createdAt: row.created_at,
  };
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

/** The line under an invite: "Joined", or when it was last sent. */
export function inviteStatusLine(invite: WalkthroughInvite, now = Date.now()): string {
  if (invite.state === "joined") return "Joined";
  if (!invite.lastSentAt) return "Invited, email not sent";
  return `Invited, sent ${timeAgo(invite.lastSentAt, now)}`;
}

function timeAgo(iso: string, now: number): string {
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
