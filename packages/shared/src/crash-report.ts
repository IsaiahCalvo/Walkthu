// Crash reports shared by the web app, the phone app and the server. Each
// report goes to the `report_client_error` database function (migration
// 20261112201000_client_errors.sql). Modeled on Survey's crashReporter.js.
//
// No personal data leaves the device: no user id, no email, and no typed text.
// Messages and stacks are scrubbed of emails, quoted text, file names, long
// ids, tokens and URL query strings before they are sent.

export type CrashKind = "react" | "error" | "rejection" | "request" | "server";

export type CrashReportInput = {
  kind: CrashKind;
  message: string | null | undefined;
  stack?: string | null;
  route?: string | null;
  build?: string | null;
  platform: string;
  browser?: string | null;
  occurredAt?: Date;
  repeats?: number;
  reportId?: string;
};

export type ReportClientErrorArgs = {
  p_kind: CrashKind;
  p_message: string;
  p_stack: string | null;
  p_route: string | null;
  p_build: string | null;
  p_platform: string;
  p_browser: string | null;
  p_occurred_at: string;
  p_repeats: number;
  p_report_id: string;
};

/** Strip what could identify a person, a site or a walkthrough. */
export function scrubCrashText(
  text: string | null | undefined,
  max?: number,
): string | null {
  if (!text) return null;
  let out = String(text)
    // Quoted text is usually a walkthrough, file or node name, or something
    // the person typed. Short single-quoted words ('x' in "reading 'x'") stay.
    .replace(/"[^"\n]*"/g, '"[text]"')
    .replace(/“[^”\n]*”/g, '"[text]"')
    .replace(/`[^`\n]*`/g, '"[text]"')
    .replace(/'([^'\n]*)'/g, (all, inner: string) =>
      /\s/.test(inner) || inner.length > 40 ? "'[text]'" : all,
    )
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/(https?:\/\/[^\s?#'"]+)[?#][^\s'"]*/g, "$1")
    .replace(
      /(?:[^\s/\\'"`()<>:;,]+ )*[^\s/\\'"`()<>:;,]+\.(?:pdf|xlsx?|csv|docx?|png|jpe?g|heic|zip|m4a|mp3|wav|webm|mp4|mov)\b/gi,
      "[file]",
    )
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "[id]",
    )
    .replace(/\b(?:eyJ[\w-]+\.){2}[\w-]+/g, "[token]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[id]")
    .replace(/\b\d{7,}\b/g, "[n]");
  if (max && out.length > max) out = `${out.slice(0, max - 1)}…`;
  return out;
}

/** Route without ids, so crashes on different walkthroughs group together. */
export function scrubRoute(path: string | null | undefined): string | null {
  if (!path) return null;
  const bare = String(path).split(/[?#]/)[0] ?? "";
  return scrubCrashText(
    bare
      .split("/")
      .map((part) =>
        /^[0-9a-f-]{16,}$/i.test(part) || /^\d+$/.test(part) || part.length > 32
          ? ":id"
          : part,
      )
      .join("/"),
    120,
  );
}

export function browserOf(userAgent: string | null | undefined): string {
  const ua = String(userAgent ?? "");
  const pick: Array<[RegExp, string]> = [
    [/Edg\/(\d+)/, "Edge"],
    [/Firefox\/(\d+)/, "Firefox"],
    [/CriOS\/(\d+)/, "Chrome iOS"],
    [/Chrome\/(\d+)/, "Chrome"],
    [/Version\/(\d+)[\d.]* .*Safari/, "Safari"],
  ];
  for (const [re, name] of pick) {
    const match = ua.match(re);
    if (match) return `${name} ${match[1]}`;
  }
  return "other";
}

export function newCrashReportId(): string {
  const random = Math.random().toString(36).slice(2, 12);
  return `${Date.now().toString(36)}-${random}`;
}

/** Shape a crash for `report_client_error`, scrubbed and clipped. */
export function toReportClientErrorArgs(
  input: CrashReportInput,
): ReportClientErrorArgs {
  return {
    p_kind: input.kind,
    p_message: scrubCrashText(input.message, 300) || "Unknown error",
    p_stack: scrubCrashText(input.stack, 1500),
    p_route: scrubRoute(input.route),
    p_build: input.build ? String(input.build).slice(0, 64) : null,
    p_platform: String(input.platform).slice(0, 24),
    p_browser: input.browser ? String(input.browser).slice(0, 32) : null,
    p_occurred_at: (input.occurredAt ?? new Date()).toISOString(),
    p_repeats: Math.max(1, Math.min(input.repeats ?? 1, 1000)),
    p_report_id: (input.reportId ?? newCrashReportId()).slice(0, 40),
  };
}

/**
 * Per-page (or per-app-launch) gate: at most `max` reports, and the same
 * message and stack only once. The server caps the overall rate as well.
 */
export function createCrashGate(max = 5) {
  const seen = new Set<string>();
  let sent = 0;
  return (args: Pick<ReportClientErrorArgs, "p_kind" | "p_message" | "p_stack">) => {
    const key = `${args.p_kind}|${args.p_message}|${args.p_stack ?? ""}`;
    if (sent >= max || seen.has(key)) return false;
    seen.add(key);
    sent += 1;
    return true;
  };
}
