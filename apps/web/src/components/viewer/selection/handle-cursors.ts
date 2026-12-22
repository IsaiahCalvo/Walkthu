/** Survey's handle cursors (src/utils/handleCursors.js), with Walkthru's own handle names added. */
import { resizeHandleCursor as surveyResizeHandleCursor } from "@/vendor/survey-viewer/src/utils/handleCursors.js";

export {
  GRAB_HANDLE_CURSOR,
  resizeArrowCursor,
  ROTATE_HANDLE_CURSOR,
} from "@/vendor/survey-viewer/src/utils/handleCursors.js";

/** Also takes `rotate` and the imported marks' `resize-nw` style names. */
export function resizeHandleCursor(handleId: string, rotationDeg = 0): string {
  const id = handleId === "rotate" ? "mtr" : handleId.replace(/^resize-/, "");
  return surveyResizeHandleCursor(id, rotationDeg);
}
