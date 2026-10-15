import { BrushElementModel, HighlighterElementModel } from "@blocksuite/affine/model";
import { field, type PointTestOptions } from "@blocksuite/std/gfx";
import { flattenNativeInk, isValidInkPolygons, type InkPolygons } from "./ink-geometry";

export type NotesInkElementModel = NotesBrushElementModel | NotesHighlighterElementModel;
type NativeInkElementModel = BrushElementModel | HighlighterElementModel;

const paths = new WeakMap<NativeInkElementModel, { ink: InkPolygons; width: number; height: number; commands: string }>();
const geometries = new WeakMap<NativeInkElementModel, { source: InkPolygons | number[][]; normalized: boolean; width: number; height: number; lineWidth: number; polygons: InkPolygons | null }>();
const nativeGeometries = new WeakMap<NativeInkElementModel, { points: number[][]; lineWidth: number; polygons: InkPolygons | null }>();

function nativeInkPolygons(model: NativeInkElementModel): InkPolygons | null {
  const cached = nativeGeometries.get(model);
  if (cached?.points === model.points && cached.lineWidth === model.lineWidth) return cached.polygons;
  const polygons = flattenNativeInk(model.points, model.lineWidth);
  nativeGeometries.set(model, { points: model.points, lineWidth: model.lineWidth, polygons });
  return polygons;
}

/** Stored coordinates follow the element's bounds through native move/resize. */
export function inkPolygons(model: NativeInkElementModel): InkPolygons | null {
  const ink = (model as NotesInkElementModel).walkthruInk;
  const source = ink ?? model.points, normalized = ink !== undefined, cached = geometries.get(model);
  if (cached?.source === source && cached.normalized === normalized && cached.width === model.w && cached.height === model.h && cached.lineWidth === model.lineWidth) return cached.polygons;
  let polygons: InkPolygons | null;
  if (ink === undefined) polygons = nativeInkPolygons(model);
  else if (!isValidInkPolygons(ink) || !validSize(model)) polygons = null;
  else {
    const local = ink.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x * model.w, y * model.h])));
    polygons = isValidInkPolygons(local) ? local : null;
  }
  geometries.set(model, { source, normalized, width: model.w, height: model.h, lineWidth: model.lineWidth, polygons });
  return polygons;
}

/** The caller owns the native transaction/stash, so an eraser drag is one undo. */
export function storeInkPolygons(model: NativeInkElementModel, polygons: InkPolygons): boolean {
  if (!(model instanceof NotesBrushElementModel || model instanceof NotesHighlighterElementModel) ||
      !validSize(model) || !isValidInkPolygons(polygons)) return false;
  const normalized = polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x / model.w, y / model.h])));
  if (!isValidInkPolygons(normalized)) return false;
  model.walkthruInk = normalized;
  return true;
}

function validSize(model: NativeInkElementModel): boolean {
  return Number.isFinite(model.w) && Number.isFinite(model.h) && model.w > 0 && model.h > 0;
}

function area(ring: number[][]): number {
  const [ox, oy] = ring[0];
  let sum = 0;
  for (let index = 1; index < ring.length; index++) sum += (ring[index - 1][0] - ox) * (ring[index][1] - oy) - (ring[index][0] - ox) * (ring[index - 1][1] - oy);
  return sum;
}

function retainedCommands(model: NotesInkElementModel): string {
  const ink = model.walkthruInk!;
  const cached = paths.get(model);
  if (cached?.ink === ink && cached.width === model.w && cached.height === model.h) return cached.commands;
  const polygons = inkPolygons(model);
  // Native canvas/SVG renderers use the nonzero fill rule. Give holes the
  // opposite winding even when imported polygon rings arrived reversed.
  const commands = polygons?.flatMap(polygon => polygon.map((ring, index) => {
    const points = (area(ring) > 0) === (index === 0) ? ring : [...ring].reverse();
    return `M${points.map(point => point.join(" ")).join("L")}Z`;
  })).join("") ?? "";
  paths.set(model, { ink, width: model.w, height: model.h, commands });
  return commands;
}

function ringContains(ring: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let index = 1; index < ring.length; index++) {
    const [ax, ay] = ring[index - 1], [bx, by] = ring[index];
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= 1e-7) return true;
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function paintedContains(polygons: InkPolygons, x: number, y: number): boolean {
  return polygons.some(polygon => ringContains(polygon[0], x, y) && !polygon.slice(1).some(ring => ringContains(ring, x, y)));
}

function ringWithin(ring: number[][], x: number, y: number, threshold: number): boolean {
  for (let index = 1; index < ring.length; index++) {
    const [ax, ay] = ring[index - 1], [bx, by] = ring[index];
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= threshold) return true;
  }
  return false;
}

function retainedIncludesPoint(model: NotesInkElementModel, px: number, py: number, options?: PointTestOptions): boolean {
  const polygons = inkPolygons(model);
  if (!polygons) return false;
  const radians = -model.rotate * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
  const dx = px - model.x - model.w / 2, dy = py - model.y - model.h / 2;
  const x = dx * cos - dy * sin + model.w / 2, y = dx * sin + dy * cos + model.h / 2;
  if (paintedContains(polygons, x, y)) return true;
  if (polygons.some(polygon => polygon.slice(1).some(ring => ringContains(ring, x, y)))) return false;
  const threshold = (options?.hitThreshold ?? 10) / Math.min(options?.zoom ?? 1, 1);
  if (!Number.isFinite(threshold) || threshold <= 0) return false;
  // Keep native selection padding around thin ink, without making an erased
  // gap between disconnected islands selectable again.
  const original = nativeInkPolygons(model);
  if (original && paintedContains(original, x, y)) return false;
  return polygons.some(polygon => ringWithin(polygon[0], x, y, threshold));
}

export class NotesBrushElementModel extends BrushElementModel {
  @field()
  accessor walkthruInk: InkPolygons | undefined = undefined;

  constructor(options: ConstructorParameters<typeof BrushElementModel>[0]) {
    super(options);
    if (!this.yMap.doc && this.walkthruInk === undefined) this.yMap.delete("walkthruInk");
  }

  override get commands(): string {
    return this.walkthruInk === undefined ? super.commands : retainedCommands(this);
  }

  override includesPoint(px: number, py: number, options?: PointTestOptions): boolean {
    return this.walkthruInk === undefined ? super.includesPoint(px, py, options) : retainedIncludesPoint(this, px, py, options);
  }
}

export class NotesHighlighterElementModel extends HighlighterElementModel {
  @field()
  accessor walkthruInk: InkPolygons | undefined = undefined;

  constructor(options: ConstructorParameters<typeof HighlighterElementModel>[0]) {
    super(options);
    if (!this.yMap.doc && this.walkthruInk === undefined) this.yMap.delete("walkthruInk");
  }

  override get commands(): string {
    return this.walkthruInk === undefined ? super.commands : retainedCommands(this);
  }

  override includesPoint(px: number, py: number, options?: PointTestOptions): boolean {
    return this.walkthruInk === undefined ? super.includesPoint(px, py, options) : retainedIncludesPoint(this, px, py, options);
  }
}
