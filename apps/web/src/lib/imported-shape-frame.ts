export const IMPORTED_SHAPE_FRAME_TAG = "WalkthruShapeFrame";
export type ImportedShapeBox = { left: number; top: number; width: number; height: number };
export type ImportedShapeFrame = ImportedShapeBox & { rotation: number };

function numericMatrix(value: unknown): value is [number, number, number, number, number, number] {
  return Array.isArray(value) && value.length === 6 && value.every(Number.isFinite);
}

/** Only a marked Walkthru Form declares an editable rectangle. A rotation
 * matrix on an arbitrary appearance may be part of the artwork itself. */
export function readImportedShapeFrame(
  ops: { fnArray: number[]; argsArray: unknown[] },
  start: number,
  bounds: ImportedShapeBox,
  pageRotation: number,
): ImportedShapeFrame | undefined {
  // PDF.js beginAnnotation, then our marked content, save, and unit box fit.
  const startArgs = ops.argsArray[start];
  const tagArgs = ops.argsArray[start + 1];
  const fit = ops.argsArray[start + 3];
  if (ops.fnArray[start] !== 80 || ops.fnArray[start + 1] !== 70 ||
      ops.fnArray[start + 2] !== 10 || ops.fnArray[start + 3] !== 12 ||
      !Array.isArray(startArgs) || !Array.isArray(tagArgs) || tagArgs[0] !== IMPORTED_SHAPE_FRAME_TAG ||
      !numericMatrix(fit) || fit[1] !== 0 || fit[2] !== 0 || fit[4] !== 0 || fit[5] !== 0 ||
      fit[0] <= 0 || fit[3] <= 0) return undefined;

  return fitImportedShapeFrame(fit[0], fit[3], startArgs[3], bounds, pageRotation);
}

export function fitImportedShapeFrame(
  formWidth: number, formHeight: number, turn: unknown, bounds: ImportedShapeBox, pageRotation: number,
): ImportedShapeFrame | undefined {
  if (!numericMatrix(turn)) return undefined;
  const [c, s, ms, c2] = turn;
  if (Math.abs(c * c + s * s - 1) > 0.00001 ||
      Math.abs(s + ms) > 0.00001 || Math.abs(c - c2) > 0.00001) return undefined;

  const quarterTurn = pageRotation % 180 !== 0;
  const width = quarterTurn ? formHeight : formWidth;
  const height = quarterTurn ? formWidth : formHeight;
  const outerWidth = Math.abs(c) * width + Math.abs(s) * height;
  const outerHeight = Math.abs(s) * width + Math.abs(c) * height;
  const scale = bounds.width / outerWidth;
  if (!Number.isFinite(scale) || scale <= 0 ||
      Math.abs(scale * outerHeight - bounds.height) > Math.max(0.05, bounds.height * 0.0001)) return undefined;
  return {
    left: bounds.left + (bounds.width - width * scale) / 2,
    top: bounds.top + (bounds.height - height * scale) / 2,
    width: width * scale,
    height: height * scale,
    rotation: (360 - Math.atan2(s, c) * 180 / Math.PI) % 360,
  };
}
