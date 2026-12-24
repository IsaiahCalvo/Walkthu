// Walkthru's types for Survey's home/accessRows.js (copied byte for byte; see README.md).
export type InviteLike = { target_email?: string | null; expires_at: string; revoked_at?: string | null; accepted_at?: string | null };
export function visibleOpenInvites<T extends InviteLike>(invites: readonly T[], members: readonly { email?: string | null }[], now?: number): T[];
