import { NOTES_COORDINATE_LIMIT, notesPlacementBounds, type NotesCanvasBounds, type NotesCanvasOrigin } from "./canvas-session";

export function notesVisualBounds(bounds: NotesCanvasBounds, rotate = 0): NotesCanvasBounds {
  const [x, y, w, h] = bounds, angle = (Number.isFinite(rotate) ? rotate : 0) * Math.PI / 180;
  const width = Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h;
  const height = Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h;
  return [x + (w - width) / 2, y + (h - height) / 2, width, height];
}

/** A single bounded delta keeps a multi-selection's relative positions intact. */
export function clampNotesMove(bounds: readonly NotesCanvasBounds[], dx: number, dy: number, origin: NotesCanvasOrigin = [0, 0]): { dx: number; dy: number } {
  if (!bounds.length || !Number.isFinite(dx) || !Number.isFinite(dy)) return { dx: 0, dy: 0 };
  let minimumX = Infinity, minimumY = Infinity, maximumX = -Infinity, maximumY = -Infinity;
  for (const bound of bounds) {
    minimumX = Math.min(minimumX, bound[0]); minimumY = Math.min(minimumY, bound[1]);
    maximumX = Math.max(maximumX, bound[0]); maximumY = Math.max(maximumY, bound[1]);
  }
  return {
    dx: Math.max(origin[0] - minimumX, Math.min(NOTES_COORDINATE_LIMIT - maximumX, dx)),
    dy: Math.max(origin[1] - minimumY, Math.min(NOTES_COORDINATE_LIMIT - maximumY, dy)),
  };
}

export function clampNotesSurfaceProps(type: string, props: Record<string, unknown>, origin: NotesCanvasOrigin = [0, 0], previous: Record<string, unknown> = {}): Record<string, unknown> {
  const next = { ...props };
  if ((type === "brush" || type === "highlighter") && typeof next.lineWidth === "number" && typeof previous.lineWidth === "number" && next.lineWidth !== previous.lineWidth && next.xywh === undefined && next.points === undefined) {
    const old: NotesCanvasBounds = [Number(previous.x), Number(previous.y), Number(previous.w), Number(previous.h)];
    if (old.every(Number.isFinite) && old[2] > 0 && old[3] > 0) {
      const rotate = Number(next.rotate ?? previous.rotate ?? 0);
      const source = type === "highlighter" ? notesVisualBounds(old, rotate) : old;
      const delta = next.lineWidth - previous.lineWidth;
      const derived: NotesCanvasBounds = [source[0] - delta / 2, source[1] - delta / 2, Math.max(source[2] - previous.lineWidth, 1) + next.lineWidth, Math.max(source[3] - previous.lineWidth, 1) + next.lineWidth];
      const visual = notesVisualBounds(derived, rotate);
      if (visual[0] < origin[0] || visual[1] < origin[1]) {
        // The native width setter first derives the thicker bound and relative
        // pressured points. Append xywh afterward to translate that same bound;
        // unchanged dimensions leave its relative points and history intact.
        next.xywh = JSON.stringify(derived);
      }
    }
  }
  if (typeof next.xywh === "string") {
    let parsed: unknown;
    try { parsed = JSON.parse(next.xywh); } catch { parsed = undefined; }
    if (Array.isArray(parsed) && parsed.length === 4 && parsed.every(value => typeof value === "number")) {
      const bound = notesPlacementBounds(parsed[0], parsed[1], parsed[2], parsed[3], origin);
      if (bound) {
        const visual = notesVisualBounds(bound, Number(next.rotate ?? previous.rotate ?? 0));
        bound[0] = Math.min(NOTES_COORDINATE_LIMIT, bound[0] + Math.max(0, origin[0] - visual[0]));
        bound[1] = Math.min(NOTES_COORDINATE_LIMIT, bound[1] + Math.max(0, origin[1] - visual[1]));
        next.xywh = JSON.stringify(bound);
      }
    }
  }
  if ((type === "brush" || type === "highlighter") && Array.isArray(next.points)) {
    const radius = Math.max(.25, Math.min(32, Number(next.lineWidth ?? previous.lineWidth ?? 4) / 2));
    next.points = next.points.map((point: unknown) => Array.isArray(point) && point.length >= 2 ? [
      Math.max(origin[0] + radius, Math.min(NOTES_COORDINATE_LIMIT - radius, Number(point[0]))),
      Math.max(origin[1] + radius, Math.min(NOTES_COORDINATE_LIMIT - radius, Number(point[1]))),
      ...point.slice(2),
    ] : point);
  }
  if (type === "connector") for (const key of ["source", "target"]) {
    const endpoint = next[key];
    if (endpoint && typeof endpoint === "object" && !Array.isArray(endpoint)) {
      const value = endpoint as Record<string, unknown>;
      if (!value.id && Array.isArray(value.position) && value.position.length === 2) next[key] = { ...value, position: [
        Math.max(origin[0], Math.min(NOTES_COORDINATE_LIMIT, Number(value.position[0]))),
        Math.max(origin[1], Math.min(NOTES_COORDINATE_LIMIT, Number(value.position[1]))),
      ] };
    }
  }
  return next;
}

/** Clip native resize scales along their original handle anchor, including rotation. */
export function clampNotesResizeScale(
  bounds: { x: number; y: number; w: number; h: number; rotate?: number },
  handleSign: { x: number; y: number },
  scale: { scaleX: number; scaleY: number },
  origin: NotesCanvasOrigin = [0, 0],
): { scaleX: number; scaleY: number } {
  const sx = Math.max(.001, Number.isFinite(scale.scaleX) ? scale.scaleX : 1);
  const sy = Math.max(.001, Number.isFinite(scale.scaleY) ? scale.scaleY : 1);
  const angle = (bounds.rotate ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = bounds.x + bounds.w / 2, cy = bounds.y + bounds.h / 2;
  const anchorX = -handleSign.x * bounds.w / 2, anchorY = -handleSign.y * bounds.h / 2;
  let fraction = 1;
  for (const x of [-bounds.w / 2, bounds.w / 2]) for (const y of [-bounds.h / 2, bounds.h / 2]) {
    const startX = cx + cos * x - sin * y, startY = cy + sin * x + cos * y;
    const localDX = (x - anchorX) * (sx - 1), localDY = (y - anchorY) * (sy - 1);
    const deltaX = cos * localDX - sin * localDY, deltaY = sin * localDX + cos * localDY;
    if (deltaX < 0) fraction = Math.min(fraction, (startX - origin[0]) / -deltaX);
    if (deltaY < 0) fraction = Math.min(fraction, (startY - origin[1]) / -deltaY);
  }
  fraction = Math.max(0, Math.min(1, fraction));
  return { scaleX: 1 + fraction * (sx - 1), scaleY: 1 + fraction * (sy - 1) };
}

/** Mirror native single/group rotation before it writes any stashed geometry. */
export function notesRotationAllowed(
  models: readonly { bounds: NotesCanvasBounds; rotate: number }[],
  start: readonly [number, number],
  current: readonly [number, number],
  snap: boolean,
  origin: NotesCanvasOrigin = [0, 0],
): boolean {
  if (!models.length) return true;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { bounds, rotate } of models) {
    const visual = models.length === 1 ? bounds : notesVisualBounds(bounds, rotate);
    left = Math.min(left, visual[0]); top = Math.min(top, visual[1]);
    right = Math.max(right, visual[0] + visual[2]); bottom = Math.max(bottom, visual[1] + visual[3]);
  }
  const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
  const angleAt = (point: readonly [number, number]) => {
    let radians = Math.atan2(point[1] - centerY, point[0] - centerX);
    if (radians < 0) radians += Math.PI * 2;
    return radians * 180 / Math.PI;
  };
  const degrees = angleAt(current) - angleAt(start);
  const angle = degrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  for (const { bounds, rotate } of models) {
    const cx = bounds[0] + bounds[2] / 2, cy = bounds[1] + bounds[3] / 2;
    let nextRotate = rotate + degrees;
    if (snap && models.length === 1) nextRotate = Math.round((nextRotate % 15) / 15) * 15 + Math.floor(nextRotate / 15) * 15;
    nextRotate = ((Math.round(nextRotate) % 360) + 360) % 360;
    const nextCX = models.length === 1 ? cx : centerX + (cx - centerX) * cos - (cy - centerY) * sin;
    const nextCY = models.length === 1 ? cy : centerY + (cx - centerX) * sin + (cy - centerY) * cos;
    const next = notesVisualBounds([nextCX - bounds[2] / 2, nextCY - bounds[3] / 2, bounds[2], bounds[3]], nextRotate);
    if (next[0] < origin[0] - 1e-8 || next[1] < origin[1] - 1e-8 || nextCX - bounds[2] / 2 > NOTES_COORDINATE_LIMIT || nextCY - bounds[3] / 2 > NOTES_COORDINATE_LIMIT) return false;
  }
  return true;
}
