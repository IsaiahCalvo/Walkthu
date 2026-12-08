// Browser-safe Company invite rules. organizations.ts imports Node's crypto,
// so anything a client component needs from it lives here instead.

type InviteState = {
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt?: string | null;
};

/** A pending Company invite that can still be accepted. An ended one holds
 * no seat (invites retest Dec 8). */
export function companyInviteIsLive(invite: InviteState, now = Date.now()): boolean {
  if (invite.status !== "pending") return false;
  if (!invite.expiresAt) return true;
  const end = Date.parse(invite.expiresAt);
  return !Number.isFinite(end) || end > now;
}
