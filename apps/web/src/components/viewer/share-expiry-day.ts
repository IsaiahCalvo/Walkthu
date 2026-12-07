import { MAX_SHARE_LINK_EXPIRY_MS, type ExpiryPolicy } from "@/lib/share-links";

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayString(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * The last moment of a picked calendar day, in this device's own time zone
 * (#646). A date field gives "YYYY-MM-DD" with no time, which the server read
 * as UTC midnight, so "today" was already past in a US evening.
 */
export function endOfLocalDay(day: string): string | null {
  const match = DAY_ONLY.exec(day);
  if (!match) return null;
  const end = new Date(0);
  end.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  end.setHours(23, 59, 59, 999);
  return dayString(end) === day ? end.toISOString() : null;
}

/** A custom-date policy with its day turned into an exact local end of day. */
export function withLocalEndOfDay(policy: ExpiryPolicy | null): ExpiryPolicy | null {
  if (!policy || typeof policy === "string") return policy;
  const end = endOfLocalDay(policy.customExpiresAt);
  if (end) return { customExpiresAt: end };
  return DAY_ONLY.test(policy.customExpiresAt) ? null : policy;
}

/**
 * Offer whole local days within the server’s 30-day cap. In a fall clock
 * change, the last day can end an hour later than the fixed cap allows.
 */
export function customExpiryDayRange(now: Date = new Date()): { min: string; max: string } {
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 29);
  last.setHours(23, 59, 59, 999);
  if (last.getTime() > now.getTime() + MAX_SHARE_LINK_EXPIRY_MS) {
    last.setDate(last.getDate() - 1);
  }
  return { min: dayString(now), max: dayString(last) };
}
