import type { AccountPlan } from "@/lib/account-plan";

/** `limit` null is no limit. */
export type UsageCount = { used: number; limit: number | null };

export type AccountUsage = {
  plan: AccountPlan;
  documents: UsageCount;
  templates: UsageCount;
  storageBytes: UsageCount;
};

export function usagePercent({ used, limit }: UsageCount): number {
  if (limit === null || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** 512 MB, 1.4 GB, 2 GB: in the 1024 steps the storage limit is checked in. */
export function usageBytesLabel(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : Number(value.toFixed(1))} ${units[unit]}`;
}

/** The Free note names the limit that set it off (Survey's freeNudgeTitle). */
export function freeUsageNote(usage: AccountUsage): string | null {
  if (usage.plan !== "free") return null;
  const storage = usagePercent(usage.storageBytes);
  const documents = usagePercent(usage.documents);
  const templates = usagePercent(usage.templates);
  const count = Math.max(documents, templates);
  if (Math.max(storage, count) < 75) return null;
  if (storage >= count) return storage >= 100 ? "Your storage is full" : "Running low on space";
  // One template is the whole Free allowance, so it is only ever full.
  if (documents < templates) return "You’ve used your free template";
  return count >= 100 ? "You’ve used all your free documents" : "You’re close to your free documents limit";
}
