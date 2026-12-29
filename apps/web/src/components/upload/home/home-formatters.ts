import { dateWords } from "@/vendor/survey-viewer/src/utils/dateWords.js";

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtUpdated(iso: string, referenceTimeMs = Date.now()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diff = (referenceTimeMs - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return dateWords(d, "en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function fmtDuration(ms: number): string {
  if (!ms || ms < 1000) return "—";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function fmtFileType(fmt: string | null | undefined): string {
  if (!fmt) return "—";
  const m = fmt.match(/[a-z0-9]+/i);
  return (m?.[0] ?? "").slice(0, 4).toUpperCase() || "—";
}

export function statOrDash(n: number | undefined | null): string {
  if (n === undefined || n === null || n === 0) return "—";
  return String(n);
}

/**
 * A walkthrough card's facts in plain words ("1 plan", "3 nodes",
 * "2 photos", "01:05 audio"). A count of zero, or one not known yet, is left
 * out instead of shown as a dash or a code.
 */
export function cardFacts(stats: {
  floors?: number | null;
  nodes?: number | null;
  photos?: number | null;
  audioMs?: number | null;
} | null | undefined): string[] {
  const facts: string[] = [];
  const count = (n: number | null | undefined, one: string, many: string) => {
    if (n) facts.push(`${n} ${n === 1 ? one : many}`);
  };
  count(stats?.floors, "plan", "plans");
  count(stats?.nodes, "node", "nodes");
  count(stats?.photos, "photo", "photos");
  const audio = fmtDuration(stats?.audioMs ?? 0);
  if (audio !== "—") facts.push(`${audio} audio`);
  return facts;
}

/** The line under a file's name on Home: "12 nodes, 30 photos". A count of
 * zero, or one not known yet, is left out. */
export function contentsLine(stats: { nodes?: number | null; photos?: number | null } | null | undefined): string {
  return cardFacts({ nodes: stats?.nodes, photos: stats?.photos }).join(", ");
}

/** Survey's Size column (DocumentsLedger formatSize): "812 B", "3.1 KB",
 * "1.20 MB", "1.05 GB", counted in thousands. Empty when unknown. */
export function fmtSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  const n = Number(bytes) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

function validDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Survey's Last edited cell, first line: the time, "4:41 PM". */
export function fmtEditedTime(iso: string | null | undefined): string {
  const d = validDate(iso);
  return d ? dateWords(d, "en-US", { hour: "numeric", minute: "2-digit" }) : "—";
}

/** Survey's long date, "Dec 12, 2026": the Last edited cell's second line
 * and the preview's dates. */
export function fmtLongDate(iso: string | null | undefined): string {
  const d = validDate(iso);
  return d ? dateWords(d, "en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
}

/** Survey's Edited cell in a project's files (shortWhen): "Today", "1d ago",
 * then the date past a month. */
export function fmtShortWhen(iso: string | null | undefined, now = Date.now()): string {
  const d = validDate(iso);
  if (!d) return "—";
  const days = Math.floor((now - d.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days < 30) return `${days}d ago`;
  return dateWords(d, "en-US", { month: "short", day: "numeric" });
}

/** Survey's relative time (homeLibrary.js relativeTime), for Last opened and
 * Created: "Just now", "3 mins ago", "2 hours ago", "Yesterday", "4 days
 * ago", "3 weeks ago", "1 month ago", then the date past a year. Empty
 * when unknown. */
export function relativeTime(iso: string | number | null | undefined, now = Date.now()): string {
  const t = typeof iso === "number" ? iso : iso ? Date.parse(iso) : 0;
  if (!t || Number.isNaN(t)) return "";
  const diff = Math.max(0, now - t);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min${min === 1 ? "" : "s"} ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  // Weeks, then months, as Drawboard's phone Dashboard reads ("3 weeks
  // ago", "1 month ago"; KAL-963, Survey's homeLibrary.js relativeTime).
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  if (days < 365) {
    const months = Math.max(1, Math.floor(days / 30.44));
    return `${months} month${months === 1 ? "" : "s"} ago`;
  }
  return dateWords(new Date(t), "en-US", { month: "short", day: "numeric", year: "numeric" });
}
