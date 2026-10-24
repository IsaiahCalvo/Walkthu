export type PageMenuEntry = { key: string; label?: string; icon?: string; disabled?: boolean; danger?: boolean; separator?: boolean; header?: boolean; more?: PageMenuEntry[]; backLabel?: string };
export function buildPageMenuItems(options: { pageNumber: number; pageNumbers?: number[] | null; pageCount: number; clipboardPage?: number | number[] | null; clipboardType?: "cut" | "copy" | null; hasTransform?: boolean; move?: { canUp: boolean; canDown: boolean } | null; select?: boolean; available?: Record<string, boolean>; compact?: boolean }): PageMenuEntry[];

export function buildCanvasPageItems(options?: { available?: Record<string, boolean>; canPasteInPlace?: boolean; readOnly?: boolean }): PageMenuEntry[];
export function runPageMenuAction(key: string, pageNumber: number | number[], handlers?: Record<string, (...args: unknown[]) => unknown>): boolean;
