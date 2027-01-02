export type InviteEmailResult =
  | { ok: true; sent: true }
  | { ok: true; sent: false; reason: string };

type EnvLike = Record<string, string | undefined>;

type SendInviteEmailInput = {
  to: string;
  organizationName: string;
  inviteUrl: string;
  env?: EnvLike;
  fetchImpl?: typeof fetch;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export type BrevoSender = {
  email: string;
  name?: string;
};

/** Parses `"Name <addr@domain>"` or `"addr@domain"` into a Brevo sender object. */
export function parseBrevoSender(from: string): BrevoSender {
  const trimmed = from.trim();
  const match = /^(.*)<([^<>]+)>$/.exec(trimmed);
  if (match) {
    const email = match[2].trim();
    const rawName = match[1].trim().replace(/^"(.*)"$/, "$1").trim();
    return rawName ? { name: rawName, email } : { email };
  }
  return { email: trimmed };
}

export function kalVoeEmailFrom(env: EnvLike): string | undefined {
  const from = env.KALVOE_EMAIL_FROM?.trim();
  if (from) return `Kal Voe — Walkthru <${parseBrevoSender(from).email}>`;
}

async function readBrevoError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: unknown;
      error?: unknown;
      code?: unknown;
    };
    const message =
      typeof body.message === "string"
        ? body.message
        : typeof body.error === "string"
          ? body.error
          : body.code;
    if (typeof message === "string" && message.trim()) return message.trim();
  } catch {
    // Fall through to status text.
  }
  return response.statusText || `Brevo returned ${response.status}.`;
}

export async function sendOrganizationInviteEmail({
  to,
  organizationName,
  inviteUrl,
  env = process.env,
  fetchImpl = fetch,
}: SendInviteEmailInput): Promise<InviteEmailResult> {
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    return { ok: true, sent: false, reason: "BREVO_API_KEY is not configured." };
  }

  const from = kalVoeEmailFrom(env) ?? env.INVITE_EMAIL_FROM?.trim();
  if (!from) {
    return { ok: true, sent: false, reason: "INVITE_EMAIL_FROM is not configured." };
  }

  const safeOrganizationName = escapeHtml(organizationName);
  const safeInviteUrl = escapeHtml(inviteUrl);
  const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: parseBrevoSender(from),
      to: [{ email: to }],
      subject: `You're invited to ${organizationName} on Walkthru`,
      textContent: [
        `You've been invited to ${organizationName} on Walkthru.`,
        "",
        "Accept the invite:",
        inviteUrl,
      ].join("\n"),
      htmlContent: [
        `<p>You've been invited to <strong>${safeOrganizationName}</strong> on Walkthru.</p>`,
        `<p><a href="${safeInviteUrl}">Accept invite</a></p>`,
        `<p>If the button does not work, open this link: ${safeInviteUrl}</p>`,
      ].join(""),
    }),
  });

  if (!response.ok) {
    const reason = await readBrevoError(response);
    return { ok: true, sent: false, reason: `Email was not sent: ${reason}` };
  }

  return { ok: true, sent: true };
}

type SendCommentMentionEmailInput = {
  to: string;
  authorName: string;
  walkthroughName: string;
  body: string;
  link: string;
  /** Where these emails are turned off. */
  settingsLink: string;
  env?: EnvLike;
  fetchImpl?: typeof fetch;
};

/** Tells someone a comment mentions them (Comments on marks, as in Survey). */
export async function sendCommentMentionEmail({
  to,
  authorName,
  walkthroughName,
  body,
  link,
  settingsLink,
  env = process.env,
  fetchImpl = fetch,
}: SendCommentMentionEmailInput): Promise<InviteEmailResult> {
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return { ok: true, sent: false, reason: "BREVO_API_KEY is not configured." };
  const from = kalVoeEmailFrom(env) ?? env.INVITE_EMAIL_FROM?.trim();
  if (!from) return { ok: true, sent: false, reason: "INVITE_EMAIL_FROM is not configured." };
  const excerpt = body.length > 500 ? `${body.slice(0, 500)}…` : body;
  const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: parseBrevoSender(from),
      to: [{ email: to }],
      subject: `${authorName} mentioned you in ${walkthroughName}`,
      textContent: [
        `${authorName} mentioned you in a comment on ${walkthroughName}:`,
        "",
        excerpt,
        "",
        "Open it:",
        link,
        "",
        "You can turn these emails off in Settings, Notifications:",
        settingsLink,
      ].join("\n"),
      htmlContent: [
        `<p><strong>${escapeHtml(authorName)}</strong> mentioned you in a comment on <strong>${escapeHtml(walkthroughName)}</strong>:</p>`,
        `<blockquote style="white-space:pre-wrap">${escapeHtml(excerpt)}</blockquote>`,
        `<p><a href="${escapeHtml(link)}">Open the comment</a></p>`,
        `<p style="font-size:12px;color:#666666">You can turn these emails off in <a href="${escapeHtml(settingsLink)}">Settings, Notifications</a>.</p>`,
      ].join(""),
    }),
  });
  if (!response.ok) {
    const reason = await readBrevoError(response);
    return { ok: true, sent: false, reason: `Email was not sent: ${reason}` };
  }
  return { ok: true, sent: true };
}
