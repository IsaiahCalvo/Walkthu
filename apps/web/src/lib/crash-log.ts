// The last 20 crashes on this device, for Settings > Crash reports to list
// and copy, as Survey's utils/crashLog.js keeps them. Each note is the same
// scrubbed one the crash reporter sends (no names, emails, file names or
// drawings), kept in this browser only.

export const CRASH_LOG_KEY = "walkthru.crashReports.v1";
export const CRASH_LOG_MAX = 20;
/** The same crash again inside this time only counts up. */
export const CRASH_REPEAT_MS = 30_000;

export type CrashRecord = {
  id: string;
  at: string;
  kind: string;
  message: string;
  stack: string;
  route: string;
  build: string;
  platform: string;
  browser: string;
  count: number;
};

const listeners = new Set<() => void>();

export function readCrashReports(): CrashRecord[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(CRASH_LOG_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((one): one is CrashRecord => Boolean(one) && typeof one === "object") : [];
  } catch {
    return [];
  }
}

function changed() {
  for (const listener of [...listeners]) listener();
}

export function onCrashRecorded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recordCrash(args: Record<string, unknown>, now = Date.now()): void {
  const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
  const list = readCrashReports();
  const last = list.at(-1);
  if (
    last &&
    last.message === text("p_message") &&
    last.kind === text("p_kind") &&
    now - Date.parse(last.at) < CRASH_REPEAT_MS
  ) {
    last.count = (last.count || 1) + 1;
  } else {
    list.push({
      id: `${now.toString(36)}-${list.length}`,
      at: new Date(now).toISOString(),
      kind: text("p_kind"),
      message: text("p_message") || "No message",
      stack: text("p_stack"),
      route: text("p_route"),
      build: text("p_build"),
      platform: text("p_platform"),
      browser: text("p_browser"),
      count: 1,
    });
  }
  try {
    window.localStorage.setItem(CRASH_LOG_KEY, JSON.stringify(list.slice(-CRASH_LOG_MAX)));
  } catch {
    return; // Full or private: a crash note must never crash the page.
  }
  changed();
}

export function clearCrashReports(): void {
  try {
    window.localStorage.removeItem(CRASH_LOG_KEY);
  } catch {
    // Nothing was kept.
  }
  changed();
}

const KIND_LABELS: Record<string, string> = {
  react: "Error screen",
  error: "Error",
  rejection: "Error (async)",
};

export function crashKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? "Error";
}

/** The notes as plain words to paste into a message, newest first. */
export function formatCrashReports(records: readonly CrashRecord[]): string {
  return [...records]
    .reverse()
    .map((one, index) =>
      [
        `#${index + 1} ${one.at} ${crashKindLabel(one.kind)}${one.count > 1 ? ` x${one.count}` : ""}`,
        `What: ${one.message}`,
        one.stack ? `Stack:\n  ${one.stack.split("\n").join("\n  ")}` : "",
        `Where: ${one.route || "-"}  Build: ${one.build || "-"}  Screen: ${one.platform || "-"}`,
        `Browser: ${one.browser || "-"}`,
      ].filter(Boolean).join("\n"),
    )
    .join("\n\n");
}
