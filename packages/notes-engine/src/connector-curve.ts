import { SurfaceBlockModel, SurfaceBlockSchema, surfaceMiddlewareExtension } from "@blocksuite/affine/blocks/surface";
import { ConnectorElementModel, ConnectorMode } from "@blocksuite/affine/model";
import { ConnectorPathGenerator } from "@blocksuite/affine/gfx/connector";
import { getBezierCurveBoundingBox, getBezierParameters, PointLocation } from "@blocksuite/affine/global/gfx";
import { field, type GfxModel } from "@blocksuite/std/gfx";
import { BlockSchemaIdentifier, type ExtensionType } from "@blocksuite/store";
import { NOTES_COORDINATE_LIMIT, type NotesCanvasOrigin } from "./canvas-session";
import { isNotesCalloutLeader, refreshNotesCallout } from "./callout-model";
import { NotesBrushElementModel, NotesHighlighterElementModel } from "./ink-model";

export type NotesCurvePoint = [number, number];
export type NotesConnectorCurve = [number, number];

/** Midpoint displacement from the chord, rather than a transient native path. */
export class NotesConnectorElementModel extends ConnectorElementModel {
  @field()
  accessor walkthruCurve: NotesConnectorCurve | undefined = undefined;

  @field()
  accessor walkthruCalloutKnee: NotesCurvePoint | undefined = undefined;

  constructor(options: ConstructorParameters<typeof ConnectorElementModel>[0]) {
    super(options);
    // Native field defaults initialize the detached creation map. Preserve the
    // optional field's absence until an actual edit; loaded maps are untouched.
    if (!this.yMap.doc && this.walkthruCurve === undefined) this.yMap.delete("walkthruCurve");
    if (!this.yMap.doc && this.walkthruCalloutKnee === undefined) this.yMap.delete("walkthruCalloutKnee");
  }
}

class NotesSurfaceBlockModel extends SurfaceBlockModel {
  protected override _extendElement(constructors: Parameters<SurfaceBlockModel["_extendElement"]>[0]) {
    super._extendElement({ ...constructors, connector: NotesConnectorElementModel, brush: NotesBrushElementModel, highlighter: NotesHighlighterElementModel });
  }
}

export const notesConnectorModelExtension: ExtensionType = {
  setup: di => di.override(BlockSchemaIdentifier("affine:surface"), () => ({
    ...SurfaceBlockSchema,
    model: { ...SurfaceBlockSchema.model, toModel: () => new NotesSurfaceBlockModel() },
  })),
};

export function notesConnectorEndpoints(model: ConnectorElementModel): [NotesCurvePoint, NotesCurvePoint] | null {
  const path = model.absolutePath;
  const source = path[0] ?? (!model.source.id ? model.source.position : undefined);
  const target = path[path.length - 1] ?? (!model.target.id ? model.target.position : undefined);
  if (!source || !target || ![source[0], source[1], target[0], target[1]].every(Number.isFinite)) return null;
  return [[source[0], source[1]], [target[0], target[1]]];
}

export function notesConnectorCurvePath(source: NotesCurvePoint, target: NotesCurvePoint, bend: NotesConnectorCurve): PointLocation[] {
  const dx = (target[0] - source[0]) / 3, dy = (target[1] - source[1]) / 3;
  const start = new PointLocation([...source]), end = new PointLocation([...target]);
  start.out = [dx + bend[0] * 4 / 3, dy + bend[1] * 4 / 3];
  end.in = [-dx + bend[0] * 4 / 3, -dy + bend[1] * 4 / 3];
  return [start, end];
}

export function notesConnectorBend(source: NotesCurvePoint, target: NotesCurvePoint, bend: NotesConnectorCurve = [0, 0]): NotesCurvePoint {
  return [(source[0] + target[0]) / 2 + bend[0], (source[1] + target[1]) / 2 + bend[1]];
}

export function notesConnectorHandleMidpoint(model: NotesConnectorElementModel, source: NotesCurvePoint, target: NotesCurvePoint): NotesCurvePoint {
  const average = notesConnectorBend(source, target);
  if (model.mode !== ConnectorMode.Curve) return average;
  if (model.walkthruCurve) return notesConnectorBend(source, target, model.walkthruCurve);
  // Selection and xywh observers run before the native path watcher has filled
  // a recreated model's path during creation or undo/redo.
  if (model.absolutePath.length < 2) return average;
  const point = model.getPointByOffsetDistance(.5);
  return point.every(Number.isFinite) ? [point[0], point[1]] : average;
}

export function notesConnectorStraightBend(source: NotesCurvePoint, target: NotesCurvePoint, bend: NotesConnectorCurve): boolean {
  const dx = target[0] - source[0], dy = target[1] - source[1], length = Math.hypot(dx, dy);
  return length > 0 && Math.abs(dx * bend[1] - dy * bend[0]) / length <= 10;
}

/** Keep the entire Bézier inside the sheet, including its true extrema. */
export function clampNotesConnectorCurve(source: NotesCurvePoint, target: NotesCurvePoint, bend: NotesConnectorCurve, origin: NotesCanvasOrigin): NotesConnectorCurve {
  if (!bend.every(Number.isFinite)) return [0, 0];
  const proposed: NotesConnectorCurve = bend.map(value => Math.max(-NOTES_COORDINATE_LIMIT, Math.min(NOTES_COORDINATE_LIMIT, value))) as NotesConnectorCurve;
  const allowed = (fraction: number) => {
    const path = notesConnectorCurvePath(source, target, [proposed[0] * fraction, proposed[1] * fraction]);
    const bound = getBezierCurveBoundingBox(getBezierParameters(path));
    return bound.x >= origin[0] - 1e-7 && bound.y >= origin[1] - 1e-7 && bound.maxX <= NOTES_COORDINATE_LIMIT + 1e-7 && bound.maxY <= NOTES_COORDINATE_LIMIT + 1e-7;
  };
  if (allowed(1)) return proposed;
  let low = 0, high = 1;
  for (let index = 0; index < 40; index++) {
    const middle = (low + high) / 2;
    if (allowed(middle)) low = middle; else high = middle;
  }
  return [proposed[0] * low, proposed[1] * low];
}

export function refreshNotesConnectorCurve(model: NotesConnectorElementModel) {
  if (isNotesCalloutLeader(model)) return;
  const bend = model.walkthruCurve, endpoints = notesConnectorEndpoints(model);
  if (model.mode !== ConnectorMode.Curve || !bend || !endpoints) return;
  ConnectorPathGenerator.updatePath(model, notesConnectorCurvePath(...endpoints, bend));
}

/** Native local path events also settle recreated callouts after endpoint derivation. */
export const notesConnectorCurveExtension = surfaceMiddlewareExtension("walkthru-connector-curve", surface => {
  let disposed = false, scheduled = false;
  const pending = new Set<NotesConnectorElementModel>();
  const schedule = (model: GfxModel | null) => {
    if (!(model instanceof NotesConnectorElementModel)) return;
    pending.add(model);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (disposed) return;
      const work = [...pending]; pending.clear();
      for (const connector of work) if (connector.isConnected) {
        if (isNotesCalloutLeader(connector)) refreshNotesCallout(connector, connector.source.id ? surface.store.getModelById(connector.source.id) : undefined);
        else refreshNotesConnectorCurve(connector);
      }
    });
  };
  const added = surface.elementAdded.subscribe(({ id }) => schedule(surface.getElementById(id)));
  const updated = surface.elementUpdated.subscribe(({ id, props, oldValues }) => {
    if (["source", "target", "mode", "walkthruCurve", "walkthruCalloutKnee"].some(key => Object.hasOwn(props, key) || Object.hasOwn(oldValues, key))) schedule(surface.getElementById(id));
    // The published native watcher derives path locally after loading a note.
    // Observe that lifecycle event instead of depending on middleware order.
    if (Object.hasOwn(props, "path")) {
      const connector = surface.getElementById(id);
      if (isNotesCalloutLeader(connector)) schedule(connector);
    }
    if (Object.hasOwn(props, "xywh") || Object.hasOwn(props, "rotate")) surface.getConnectors(id).forEach(schedule);
  });
  const blocks = surface.store.slots.blockUpdated.subscribe(payload => {
    if (payload.type === "add" || payload.type === "update" && payload.props.key === "xywh") surface.getConnectors(payload.id).forEach(schedule);
  });
  surface.getElementsByType("connector").forEach(schedule);
  return () => { disposed = true; pending.clear(); added.unsubscribe(); updated.unsubscribe(); blocks.unsubscribe(); };
});
