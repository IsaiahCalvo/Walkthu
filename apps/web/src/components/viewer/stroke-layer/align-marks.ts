// Align and space picked marks (Nightly, flag "align-marks"). The rules are
// Survey's own utils/alignMarks.js, copied byte for byte into
// vendor/survey-viewer (KAL-966), so both apps line marks up the same way.
// This file adds Walkthru's types and menu rows. Boxes in, one move per box out.
//
// A box is { left, top, width, height } in page shares (0..1).

import {
  isNoopPlan as surveyIsNoopPlan,
  planAlign as surveyPlanAlign,
  planDistribute as surveyPlanDistribute,
  unionBox,
  type ArrangeBox,
  type ArrangeMove,
} from "@/vendor/survey-viewer/src/utils/alignMarks";

export type { ArrangeBox, ArrangeMove };
export { unionBox };

export const ALIGN_MODES = ["left", "center", "right", "top", "middle", "bottom"] as const;
export const DISTRIBUTE_MODES = ["horizontal", "vertical"] as const;
export type AlignMode = (typeof ALIGN_MODES)[number];
export type DistributeMode = (typeof DISTRIBUTE_MODES)[number];

/** The mark menu's rows, in Survey's words and order. */
export const ALIGN_MENU: ReadonlyArray<{ mode: AlignMode; label: string }> = [
  { mode: "left", label: "Align left" },
  { mode: "center", label: "Align centers" },
  { mode: "right", label: "Align right" },
  { mode: "top", label: "Align top" },
  { mode: "middle", label: "Align middles" },
  { mode: "bottom", label: "Align bottom" },
];
export const DISTRIBUTE_MENU: ReadonlyArray<{ mode: DistributeMode; label: string }> = [
  { mode: "horizontal", label: "Space evenly across" },
  { mode: "vertical", label: "Space evenly down" },
];

export const planAlign = (boxes: ReadonlyArray<ArrangeBox | null>, mode: AlignMode): ArrangeMove[] =>
  surveyPlanAlign(boxes, mode);

export const planDistribute = (boxes: ReadonlyArray<ArrangeBox | null>, mode: DistributeMode): ArrangeMove[] =>
  surveyPlanDistribute(boxes, mode);

/**
 * True when every move is (close to) zero: the menu item would do nothing.
 * Walkthru's boxes are page shares (0..1), not Survey's page points, so
 * Survey's default of 0.01 would be a whole 1% of the page here.
 */
export const isNoopPlan = (moves: readonly ArrangeMove[], epsilon = 1e-6): boolean => surveyIsNoopPlan(moves, epsilon);
