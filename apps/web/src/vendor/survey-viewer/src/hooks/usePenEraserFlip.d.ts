// Walkthru's types for Survey's usePenEraserFlip.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export function usePenEraserFlip<T extends string>(options: {
  enabled: boolean;
  activeTool: T;
  setActiveTool: (tool: T, meta?: { source: string }) => void;
  pageSelector?: string;
}): void;
