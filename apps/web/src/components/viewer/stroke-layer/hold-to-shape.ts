// Hold to shape: end a stroke by holding still and it snaps to the shape it
// looks like. Survey's own rules (vendor/survey-viewer/src/utils/holdToShape.js),
// so both apps snap the same strokes. Change them in Survey, then sync.
import {
  SMART_INK_HOLD_MS,
  SMART_INK_STILL_PX,
  createHoldWatch,
  fitStroke,
  fittedPreviewPoints,
  keepFitOnPage,
  type StrokeFit,
} from "@/vendor/survey-viewer/src/utils/holdToShape.js";

export const HOLD_TO_SHAPE_MS = SMART_INK_HOLD_MS;
export const HOLD_TO_SHAPE_STILL_PX = SMART_INK_STILL_PX;

export type HeldShape = StrokeFit;

export const fitHeldStroke = fitStroke;
export const heldShapePreview = fittedPreviewPoints;
export const watchForHold = createHoldWatch;
export const keepHeldShapeOnPage = keepFitOnPage;
