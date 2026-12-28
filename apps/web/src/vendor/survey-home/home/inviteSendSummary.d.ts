// Walkthru's types for Survey's home/inviteSendSummary.js (copied byte for byte; see README.md).
export type InviteResult = { success: boolean; invite?: { id: string; token: string }; emailSent?: boolean | null; retryable?: boolean; alreadyInvited?: boolean; deliveryUncertain?: boolean; error?: string };
export type InviteEntry = { email: string; result: InviteResult };
export type InviteSendItem = { email: string; state: string; text: string; canRetry: boolean; canCopyLink: boolean; invite: { id: string; token: string } | null };
export function summarizeInviteSend(entries: readonly InviteEntry[], options?: { roleLabel?: string }): {
  tone: "success" | "warning" | "danger" | null; message: string; items: InviteSendItem[];
};
export function mergeRetryResult(original: InviteEntry, retry: unknown): InviteEntry;
/** The typed addresses, each once in lower case, and the pieces that are not an address. */
export function splitInviteEmails(raw: string): { emails: string[]; bad: string[] };
/** The line for pieces that are not addresses, or "". */
export function badInviteEmailsText(bad: readonly string[]): string;
/** The line for the sender's own address among the typed ones, or "". */
export function ownInviteEmailText(emails: readonly string[], ownEmail: string | null | undefined): string;
