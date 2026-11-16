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
  return d.toLocaleDateString("en-US", {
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
