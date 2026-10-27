import type { BlockSchemaType } from "@blocksuite/store";

export interface NotesViewport {
  zoom: number;
  center: [number, number];
}

export type NotesCanvasOrigin = readonly [number, number];
export type NotesCanvasBounds = [number, number, number, number];
export const NOTES_CANVAS_PADDING = 32;
export const NOTES_COORDINATE_LIMIT = 10_000_000;
export const NOTES_ZOOM_MIN = .1;
export const NOTES_ZOOM_MAX = 4;

const viewportSize = (size: number) => Number.isFinite(size) && size > 0 ? size : 0;
const boundedZoom = (zoom: number) => Math.max(NOTES_ZOOM_MIN, Math.min(NOTES_ZOOM_MAX, Number.isFinite(zoom) ? zoom : 1));

/** Optional native page metadata; undefined defaults never write during hydration. */
export function withNotesCanvasOrigin(schema: BlockSchemaType): BlockSchemaType {
  const props = schema.model.props;
  return { ...schema, model: { ...schema.model, props: internal => ({ ...props?.(internal), canvasOrigin: undefined }) } };
}

export function readNotesCanvasOrigin(value: unknown): NotesCanvasOrigin | undefined {
  return Array.isArray(value) && value.length === 2 && value.every(coordinate => typeof coordinate === "number" && Number.isFinite(coordinate) && coordinate <= 0 && coordinate >= -NOTES_COORDINATE_LIMIT)
    ? [value[0], value[1]] : undefined;
}

/** The model coordinate of the displayed sheet's top-left; imported data stays intact. */
export function notesCanvasOrigin(bounds?: readonly number[] | null): NotesCanvasOrigin {
  if (!bounds || bounds.length !== 4 || !bounds.every(Number.isFinite)) return [0, 0];
  return [
    Math.max(-NOTES_COORDINATE_LIMIT, bounds[0] < 0 ? bounds[0] - NOTES_CANVAS_PADDING : 0),
    Math.max(-NOTES_COORDINATE_LIMIT, bounds[1] < 0 ? bounds[1] - NOTES_CANVAS_PADDING : 0),
  ];
}

/** A stored corner never contracts when the legacy object at its edge disappears. */
export function resolveNotesCanvasOrigin(bounds: readonly number[] | null | undefined, stored?: unknown): NotesCanvasOrigin {
  const derived = notesCanvasOrigin(bounds), saved = readNotesCanvasOrigin(stored);
  // Older clients can add content outside a saved corner. Expand only far enough
  // to keep that content reachable, retaining the saved corner on the other axis.
  return saved ? [Math.min(saved[0], derived[0]), Math.min(saved[1], derived[1])] : derived;
}

/** Clamp the visible top-left, rather than the camera center, at the actual zoom. */
export function clampNotesViewport(viewport: NotesViewport, width: number, height: number, origin: NotesCanvasOrigin = [0, 0]): NotesViewport {
  const zoom = boundedZoom(viewport.zoom);
  const center = viewport.center.map((value, axis) => {
    const half = viewportSize(axis === 0 ? width : height) / (2 * zoom);
    const start = origin[axis];
    return Math.max(start, Math.min(NOTES_COORDINATE_LIMIT, Number.isFinite(value) ? value - half : start)) + half;
  }) as [number, number];
  return { zoom, center };
}

export function notesHomeViewport(width: number, height: number, zoom = 1, origin: NotesCanvasOrigin = [0, 0]): NotesViewport {
  return clampNotesViewport({ zoom, center: [origin[0], origin[1]] }, width, height, origin);
}

/** Fit the primary writing width at its beginning; note height never shrinks text. */
export function notesFitWidthViewport(bounds: NotesCanvasBounds, width: number, height: number, origin: NotesCanvasOrigin = [0, 0]): NotesViewport {
  const available = Math.max(1, viewportSize(width) - 2 * NOTES_CANVAS_PADDING);
  const contentWidth = Number.isFinite(bounds[2]) && bounds[2] > 0 ? bounds[2] : 480;
  const zoom = Math.max(.5, Math.min(1, available / contentWidth));
  const left = Math.max(origin[0], bounds[0] - NOTES_CANVAS_PADDING / zoom);
  const top = Math.max(origin[1], bounds[1] - NOTES_CANVAS_PADDING / zoom);
  return clampNotesViewport({ zoom, center: [left + viewportSize(width) / (2 * zoom), top + viewportSize(height) / (2 * zoom)] }, width, height, origin);
}

const viewports = new Map<string, NotesViewport>();
const limit = 128;

export function rememberNotesViewport(id: string, viewport: NotesViewport) {
  if (!Number.isFinite(viewport.zoom) || viewport.zoom < NOTES_ZOOM_MIN || viewport.zoom > NOTES_ZOOM_MAX || !viewport.center.every(Number.isFinite)) return;
  viewports.delete(id);
  viewports.set(id, { zoom: viewport.zoom, center: [...viewport.center] });
  if (viewports.size > limit) viewports.delete(viewports.keys().next().value!);
}

export function notesViewport(id: string): NotesViewport | undefined {
  const saved = viewports.get(id);
  return saved ? { zoom: saved.zoom, center: [...saved.center] } : undefined;
}

export function notesFlowWidth(hostWidth: number) {
  return Math.max(240, Math.min(480, (Number.isFinite(hostWidth) && hostWidth > 0 ? hostWidth : 360) - 48));
}

export function notesInitialViewport(bounds: NotesCanvasBounds, width: number, height: number, origin: NotesCanvasOrigin = [0, 0]): NotesViewport {
  return clampNotesViewport({ zoom: 1, center: [bounds[0] + viewportSize(width) / 2 - NOTES_CANVAS_PADDING, bounds[1] + viewportSize(height) / 2 - NOTES_CANVAS_PADDING] }, width, height, origin);
}

export function notesPlacementBounds(x: number, y: number, width: number, height: number, origin: NotesCanvasOrigin = [0, 0]): NotesCanvasBounds | null {
  if (![x, y, width, height].every(value => Number.isFinite(value) && Math.abs(value) <= NOTES_COORDINATE_LIMIT) || width < 0 || height < 0) return null;
  return [Math.max(origin[0], x), Math.max(origin[1], y), width, height];
}
