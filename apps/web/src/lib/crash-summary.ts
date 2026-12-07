import "server-only";
import { kalVoeEmailFrom, parseBrevoSender } from "./email-server";

export type ClientErrorRow = {
  kind: string;
  message: string;
  platform: string | null;
  route: string | null;
  repeats: number | null;
  received_at: string;
};

export type CrashGroup = {
  kind: string;
  message: string;
  count: number;
  platforms: string[];
  routes: string[];
};

export type CrashSummary = { total: number; groups: CrashGroup[] };

/** Group the last day's reports by kind + message, biggest first. */
export function summarizeCrashes(rows: ClientErrorRow[], top = 10): CrashSummary {
  const byKey = new Map<string, CrashGroup>();
  let total = 0;
  for (const row of rows) {
    if (/^ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)\.?$/.test(row.message.trim())) {
      continue;
    }
    const count = Math.max(1, row.repeats ?? 1);
    total += count;
    const key = `${row.kind}|${row.message}`;
    const group =
      byKey.get(key) ??
      { kind: row.kind, message: row.message, count: 0, platforms: [], routes: [] };
    group.count += count;
    if (row.platform && !group.platforms.includes(row.platform)) group.platforms.push(row.platform);
    if (row.route && !group.routes.includes(row.route) && group.routes.length < 3) {
      group.routes.push(row.route);
    }
    byKey.set(key, group);
  }
  const groups = [...byKey.values()].sort((a, b) => b.count - a.count).slice(0, top);
  return { total, groups };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function crashSummaryEmail(summary: CrashSummary, dayLabel: string) {
  const subject = `Walkthru: ${summary.total} crash${summary.total === 1 ? "" : "es"} on ${dayLabel}`;
  const lines = summary.groups.map(
    (g) =>
      `${g.count}× [${g.kind}] ${g.message} (${g.platforms.join(", ") || "unknown"}${g.routes.length ? `; ${g.routes.join(", ")}` : ""})`,
  );
  const reportCount = `${summary.total} crash report${summary.total === 1 ? "" : "s"} in the last 24 hours.`;
  const text = [reportCount, "", ...lines].join("\n");
  const rows = summary.groups.map((group) => {
    const details = [group.platforms.join(", ") || "Unknown platform", ...group.routes].join(" · ");
    return `<tr>
      <td valign="top" style="padding:14px 8px 14px 0;border-top:1px solid #ececec;word-wrap:break-word;overflow-wrap:anywhere;">
        <div style="font-size:12px;line-height:18px;color:#666666;">${escapeHtml(group.kind)}</div>
        <div style="font-size:15px;line-height:22px;font-weight:600;">${escapeHtml(group.message)}</div>
        <div style="padding-top:4px;font-size:12px;line-height:18px;color:#666666;">${escapeHtml(details)}</div>
      </td>
      <td width="64" align="right" valign="top" style="padding:14px 0;border-top:1px solid #ececec;">
        <table role="presentation" align="right" cellpadding="0" cellspacing="0" border="0">
          <tr><td bgcolor="#ba4f2c" style="padding:4px 8px;border-radius:6px;color:#ffffff;font-size:13px;line-height:18px;font-weight:700;white-space:nowrap;">${group.count}×</td></tr>
        </table>
      </td>
    </tr>`;
  }).join("");
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Walkthru crash summary</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f6">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #ececec;border-radius:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#131313;">
        <tr><td align="left" style="padding:22px 20px;font-size:13px;line-height:20px;font-weight:700;letter-spacing:1px;">KAL VOE <span style="color:#ba4f2c;">/ WALKTHRU</span></td></tr>
        <tr><td height="2" bgcolor="#ba4f2c" style="font-size:0;line-height:2px;mso-line-height-rule:exactly;">&nbsp;</td></tr>
        <tr><td align="left" style="padding:22px 20px 10px;">
          <div style="font-size:13px;line-height:20px;color:#666666;">${escapeHtml(dayLabel)} · UTC</div>
          <h1 style="margin:4px 0 8px;font-size:24px;line-height:30px;">Daily crash summary</h1>
          <p style="margin:0 0 18px;font-size:15px;line-height:22px;color:#4b4b4b;">${reportCount}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">${rows}</table>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <div style="padding-top:14px;font-family:Arial,sans-serif;font-size:12px;line-height:18px;color:#666666;"><a href="https://kalvoe.com" style="color:#666666;">kalvoe.com</a></div>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}

export async function sendOwnerEmail(
  message: { subject: string; text: string; html: string },
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = env.BREVO_API_KEY?.trim();
  const from = kalVoeEmailFrom(env) ?? (env.ALERT_EMAIL_FROM?.trim() || env.INVITE_EMAIL_FROM?.trim());
  const to = env.ALERT_EMAIL_TO?.trim();
  if (!apiKey || !from || !to) {
    return { sent: false, reason: "BREVO_API_KEY, ALERT_EMAIL_TO or a from address is missing." };
  }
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
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html,
    }),
  });
  return response.ok ? { sent: true } : { sent: false, reason: `Brevo ${response.status}` };
}
