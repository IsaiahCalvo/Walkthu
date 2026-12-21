// Walkthru's types for Survey's alignMarks.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type ArrangeBox = { left: number; top: number; width: number; height: number };
export type ArrangeMove = { dx: number; dy: number };
export const ARRANGE_SELECTION_EVENT: string;
export function requestArrangeSelection(pageNumber: number, op: string, mode: string): void;
export const ALIGN_MODES: readonly string[];
export const DISTRIBUTE_MODES: readonly string[];
export function unionBox(boxes: ReadonlyArray<ArrangeBox | null | undefined>): ArrangeBox | null;
export function planAlign(boxes: ReadonlyArray<ArrangeBox | null | undefined>, mode: string): ArrangeMove[];
export function planDistribute(boxes: ReadonlyArray<ArrangeBox | null | undefined>, mode: string): ArrangeMove[];
export function isNoopPlan(moves: ReadonlyArray<ArrangeMove | null | undefined>, epsilon?: number): boolean;
