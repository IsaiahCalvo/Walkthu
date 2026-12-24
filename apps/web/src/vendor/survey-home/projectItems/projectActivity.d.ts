// Walkthru's types for Survey's projectItems/projectActivity.js (copied byte for byte; see README.md).
export type ProjectEvent = {
  id: string | number; actor_id: string | null; action: string; subject_id: string | null; subject_name: string | null;
  from_value: string | null; to_value: string | null; created_at: string;
};
export const ACTIVITY_PAGE: number;
export function describeProjectEvent(event: ProjectEvent, options?: { memberName?: (id: string) => string }): string;
export function groupActivity(events: readonly ProjectEvent[]): { at: number; events: ProjectEvent[] }[];
export function bucketLabel(at: number, now?: number, locale?: string): string;
export function eventDocumentId(event: ProjectEvent): string | null;
