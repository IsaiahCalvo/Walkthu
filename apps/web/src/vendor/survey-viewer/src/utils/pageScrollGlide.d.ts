// Walkthru's types for Survey's pageScrollGlide.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export function startPageGlide(options: { el: HTMLElement; to: number; axis?: "top" | "left"; durationMs?: number }): { cancel: (reason?: string) => void } | null;
