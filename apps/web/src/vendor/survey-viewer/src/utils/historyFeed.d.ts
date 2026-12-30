export const HISTORY_FILTERS: ReadonlyArray<{ id: string; label: string }>;
export const HISTORY_STATUS_LEGEND: ReadonlyArray<{ id: string; label: string }>;
export function buildHistoryFeed(
  rows: readonly unknown[],
  options?: {
    currentUserId?: string | null;
    filter?: string;
    statuses?: readonly string[];
    query?: string;
    now?: number;
    markIds?: readonly string[] | null;
  },
): { items: unknown[]; groupCount: number };
export function historyClockLabel(ms: number, now?: number): string;
export function historyRangeLabel(firstMs: number, lastMs: number, now?: number): string;
export function historyShortVerb(kind: string): string;
export function historyTypeKey(value: unknown, annotation?: unknown): string;
