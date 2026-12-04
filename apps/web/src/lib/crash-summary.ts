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
    .replaceAll('"', "&quot;");
}

export function crashSummaryEmail(summary: CrashSummary, dayLabel: string) {
  const subject = `Walkthru: ${summary.total} crash${summary.total === 1 ? "" : "es"} on ${dayLabel}`;
  const lines = summary.groups.map(
    (g) =>
      `${g.count}× [${g.kind}] ${g.message} (${g.platforms.join(", ") || "unknown"}${g.routes.length ? `; ${g.routes.join(", ")}` : ""})`,
  );
  const text = [`${summary.total} crash reports in the last 24 hours.`, "", ...lines].join("\n");
  const html = [
    `<p>${summary.total} crash reports in the last 24 hours.</p>`,
    "<ol>",
    ...summary.groups.map(
      (g) =>
        `<li><strong>${g.count}×</strong> [${escapeHtml(g.kind)}] ${escapeHtml(g.message)}<br><small>${escapeHtml(g.platforms.join(", ") || "unknown")}${g.routes.length ? ` · ${escapeHtml(g.routes.join(", "))}` : ""}</small></li>`,
    ),
    "</ol>",
  ].join("");
  return { subject, text, html };
}

export async function sendOwnerEmail(
  message: { subject: string; text: string; html: string },
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = env.BREVO_API_KEY?.trim();
  const from = kalVoeEmailFrom(env) ?? (env.ALERT_EMAIL_FROM ?? env.INVITE_EMAIL_FROM)?.trim();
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
