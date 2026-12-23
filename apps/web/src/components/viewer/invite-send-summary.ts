import type { InviteToWalkthroughResult } from "@/app/actions/walkthrough-invite-actions";

// One plain summary of an "Invite by email" send, after Survey's
// inviteSendSummary.js: what happened to each address, and whether its email
// can be tried again.

export type InviteSend = { email: string; result: InviteToWalkthroughResult };
export type InviteSendItem = { email: string; text: string; tone: "warning" | "danger"; inviteId: string | null };
export type InviteSendSummary =
  | { tone: "success"; message: string }
  | { tone: "warning" | "danger"; message: string; items: InviteSendItem[]; total: number };

function describe({ email, result }: InviteSend): InviteSendItem | null {
  if (!result.ok) {
    // "a@b.c is already invited." names the person itself.
    const text = result.reason.startsWith(email) ? result.reason : `Couldn’t invite ${email}. ${result.reason}`;
    return { email, text, tone: "danger", inviteId: null };
  }
  if (result.emailSent) return null;
  return {
    email,
    text: `${email} can open the document once they sign in with this email, but the invite email didn’t send. Try again.`,
    tone: "warning",
    inviteId: result.invite.id,
  };
}

export function summarizeInviteSend(sends: readonly InviteSend[], role: string): InviteSendSummary {
  const items = sends.map(describe).filter((item) => item !== null);
  if (!items.length) {
    return {
      tone: "success",
      message: sends.length === 1 ? `Sent ${role} invite to ${sends[0].email}.` : `Sent ${sends.length} ${role} invites.`,
    };
  }
  return {
    tone: items.some((item) => item.tone === "danger") ? "danger" : "warning",
    message: sends.length === 1 ? items[0].text : `${sends.length - items.length} of ${sends.length} invite emails sent.`,
    items,
    total: sends.length,
  };
}

/** The addresses typed, split on spaces, commas and semicolons, each once. */
export function parseInviteEmails(raw: string): string[] {
  const typed = raw.split(/[\s,;]+/).map((part) => part.trim().toLowerCase());
  return [...new Set(typed.filter((part) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(part)))];
}
