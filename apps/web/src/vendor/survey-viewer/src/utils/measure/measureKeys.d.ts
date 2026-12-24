// Walkthru's types for Survey's measureKeys.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { MeasureKind } from "@/lib/measure/measure-scale";

type KeyPress = Pick<KeyboardEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey" | "code" | "key">;
export function measureKindForKey(event: KeyPress, options?: { depth?: boolean }): MeasureKind | null;
export function measureKeyBadge(kind: MeasureKind, options?: { depth?: boolean }): string | null;
