import type { ExpiryPolicy } from "@/lib/share-links";

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayString(date: Date): string {
  const y = date.getFullYear();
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
  const end = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}

/** A custom-date policy with its day turned into an exact local end of day. */
export function withLocalEndOfDay(policy: ExpiryPolicy | null): ExpiryPolicy | null {
  if (!policy || typeof policy === "string") return policy;
  const end = endOfLocalDay(policy.customExpiresAt);
  return end ? { customExpiresAt: end } : policy;
}

/**
 * Days the date field offers: today through 29 days on. The end of the 29th
 * day is always inside the server's 30-day cap.
 */
export function customExpiryDayRange(now: Date = new Date()): { min: string; max: string } {
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 29);
  return { min: dayString(now), max: dayString(last) };
}
