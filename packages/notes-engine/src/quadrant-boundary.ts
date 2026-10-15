import { GfxExtension, InteractivityExtension, InteractivityIdentifier, type GfxController, type GfxModel, type Viewport } from "@blocksuite/std/gfx";
import type { EventName } from "@blocksuite/std";
import { readNotesCanvasOrigin, resolveNotesCanvasOrigin, NOTES_COORDINATE_LIMIT, type NotesCanvasBounds, type NotesCanvasOrigin } from "./canvas-session";
import { clampNotesMove, clampNotesResizeScale, clampNotesSurfaceProps, notesRotationAllowed, notesVisualBounds } from "./quadrant-geometry";
import { installNotesViewportBoundary } from "./viewport-boundary";

const origins = new WeakMap<Viewport, NotesCanvasOrigin>();
const viewportStops = new WeakMap<Viewport, () => void>();
export const notesViewportOrigin = (viewport: Viewport): NotesCanvasOrigin => origins.get(viewport) ?? [0, 0];

export function initializeNotesCanvasOrigin(gfx: GfxController): NotesCanvasOrigin {
  const bound = gfx.elementsBound;
  const stored = (gfx.doc.root?.props as { canvasOrigin?: unknown } | undefined)?.canvasOrigin;
  const origin = resolveNotesCanvasOrigin(bound ? [bound.x, bound.y, bound.w, bound.h] : undefined, stored);
  origins.set(gfx.viewport, origin);
  return origin;
}

/** Call only from an authorized content edit, never from load or navigation. */
export function persistNotesCanvasOrigin(gfx: GfxController): boolean {
  const root = gfx.doc.root;
  if (gfx.doc.readonly || !root) return false;
  const origin = notesViewportOrigin(gfx.viewport);
  const stored = readNotesCanvasOrigin((root.props as { canvasOrigin?: unknown }).canvasOrigin);
  if (stored && stored[0] === origin[0] && stored[1] === origin[1]) return false;
  // This coordinate anchor outlives user undo: a marker-only history entry would
  // shift the sheet after undo/reload and require a second edit to restore it.
  gfx.doc.withoutTransact(() => gfx.doc.updateBlock(root, { canvasOrigin: [...origin] }));
  return true;
}

function modelBounds(model: GfxModel): NotesCanvasBounds {
  return notesVisualBounds([model.x, model.y, model.w, model.h], model.rotate);
}

/** Uses the release's public Gfx controller extension hook before native mount. */
export class NotesCanvasViewportExtension extends GfxExtension {
  static override key = "walkthru-notes-quadrant-viewport";
  static override extendGfx(gfx: GfxController) {
    viewportStops.set(gfx.viewport, installNotesViewportBoundary(gfx.viewport, () => notesViewportOrigin(gfx.viewport)));
    const update = gfx.updateElement;
    gfx.updateElement = function(element, props) {
      const model = typeof element === "string" ? this.getElementById<GfxModel>(element) : element;
      if (!model) return update.call(this, element, props);
      const previous = model as unknown as Record<string, unknown>;
      const type = "type" in model ? model.type : model.flavour;
      update.call(this, element, clampNotesSurfaceProps(type, props, notesViewportOrigin(this.viewport), previous));
    };
  }
  override mounted() {
    if (!viewportStops.has(this.gfx.viewport)) viewportStops.set(this.gfx.viewport, installNotesViewportBoundary(this.gfx.viewport, () => notesViewportOrigin(this.gfx.viewport)));
  }
  override unmounted() {
    viewportStops.get(this.gfx.viewport)?.();
    viewportStops.delete(this.gfx.viewport);
  }
}

/** Native drag and resize still own stashing, commit and history boundaries. */
export class NotesCanvasMovementExtension extends InteractivityExtension {
  static override key = "walkthru-notes-quadrant-movement";
  override mounted() {
    this.action.onDragInitialize(() => {
      const clamp = (context: { elements: { originalBound: { x: number; y: number; w: number; h: number }; model: GfxModel }[]; dx: number; dy: number }) => {
        const bounds = context.elements.map(({ originalBound: bound, model }) => notesVisualBounds([bound.x, bound.y, bound.w, bound.h], model.rotate));
        Object.assign(context, clampNotesMove(bounds, context.dx, context.dy, notesViewportOrigin(this.gfx.viewport)));
      };
      return { onDragMove: clamp, onDragEnd: clamp };
    });
    this.action.onElementResize(() => ({ onResizeMove: context => {
      const scale = clampNotesResizeScale(context.originalBound, context.handleSign, context, notesViewportOrigin(this.gfx.viewport));
      // Native suggestions are resolved after every extension. Supply the final
      // bounded scale so a preceding alignment snap cannot cross the origin.
      context.suggest(scale);
    } }));
  }
}

const creationEvents = ["pointerDown", "pointerMove", "pointerUp", "click", "dragStart", "dragMove", "dragEnd"] as const satisfies readonly EventName[];
const creating = new Set(["brush", "highlighter", "shape", "connector", "walkthru-shape", "walkthru-place", "walkthru-callout"]);

/** Install before pointer normalization, whose public handlers run first. */
export function installNotesCreationBoundary(gfx: GfxController, canEdit: () => boolean, strokeWidth: () => number): () => void {
  let rotationStart: { pointerId: number; point: [number, number]; models: { bounds: NotesCanvasBounds; rotate: number }[] } | undefined;
  const stops = creationEvents.map(name => gfx.std.event.add(name, context => {
    if (!canEdit() || !creating.has(gfx.tool.currentToolName$.peek()) || !context.has("pointerState")) return;
    const pointer = context.get("pointerState"), viewport = gfx.viewport, origin = notesViewportOrigin(viewport);
    const [x, y] = viewport.toModelCoord(pointer.x, pointer.y);
    const ink = ["brush", "highlighter"].includes(gfx.tool.currentToolName$.peek());
    const margin = ink ? Math.max(.25, Math.min(32, strokeWidth() / 2)) : 0;
    const boundedX = Math.max(origin[0] + margin, Math.min(NOTES_COORDINATE_LIMIT - margin, x));
    const boundedY = Math.max(origin[1] + margin, Math.min(NOTES_COORDINATE_LIMIT - margin, y));
    if (boundedX !== x || boundedY !== y) {
      const [viewX, viewY] = viewport.toViewCoord(boundedX, boundedY);
      pointer.point = { x: viewX, y: viewY };
    }
  }));
  const pointerdown = (event: PointerEvent) => {
    if (!canEdit()) return;
    rotationStart = {
      pointerId: event.pointerId,
      point: gfx.viewport.toModelCoordFromClientCoord([event.clientX, event.clientY]),
      models: gfx.selection.selectedElements.map(model => ({ bounds: [model.x, model.y, model.w, model.h], rotate: model.rotate })),
    };
    const snapshot = rotationStart;
    // The pointer-coordinate capture listener settles a pending host resize
    // later in this same dispatch, before the native rotation handler starts.
    queueMicrotask(() => {
      if (rotationStart === snapshot) snapshot.point = gfx.viewport.toModelCoordFromClientCoord([event.clientX, event.clientY]);
    });
  };
  const pointermove = (event: PointerEvent) => {
    if (!canEdit() || !rotationStart || rotationStart.pointerId !== event.pointerId || gfx.std.get(InteractivityIdentifier).activeInteraction$.peek()?.type !== "rotate") return;
    const point = gfx.viewport.toModelCoordFromClientCoord([event.clientX, event.clientY]);
    if (!notesRotationAllowed(rotationStart.models, rotationStart.point, point, event.shiftKey, notesViewportOrigin(gfx.viewport))) {
      // Native rotation has no extension action in this release and assigns
      // xywh directly. Reject its crossing proposal before its bubble handler.
      event.preventDefault(); event.stopImmediatePropagation();
    }
  };
  const pointerend = (event: PointerEvent) => { if (rotationStart?.pointerId === event.pointerId) rotationStart = undefined; };
  const keydown = (event: KeyboardEvent) => {
    if (!canEdit() || gfx.selection.editing || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.composedPath().some(target=>target instanceof Element && target.closest("audio,video,input,textarea,rich-text,[contenteditable='true']"))) return;
    const selected = gfx.selection.selectedElements;
    if (!selected.length || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const amount = event.shiftKey ? 10 : 1;
    const dx = event.key === "ArrowLeft" ? -amount : event.key === "ArrowRight" ? amount : 0;
    const dy = event.key === "ArrowUp" ? -amount : event.key === "ArrowDown" ? amount : 0;
    const bounded = clampNotesMove(selected.map(modelBounds), dx, dy, notesViewportOrigin(gfx.viewport));
    if (bounded.dx !== dx || bounded.dy !== dy) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  gfx.std.host.addEventListener("keydown", keydown, true);
  gfx.std.host.addEventListener("pointerdown", pointerdown, true);
  gfx.std.host.addEventListener("pointermove", pointermove, true);
  gfx.std.host.addEventListener("pointerup", pointerend, true);
  gfx.std.host.addEventListener("pointercancel", pointerend, true);
  return () => {
    stops.forEach(stop => stop());
    gfx.std.host.removeEventListener("keydown", keydown, true);
    gfx.std.host.removeEventListener("pointerdown", pointerdown, true);
    gfx.std.host.removeEventListener("pointermove", pointermove, true);
    gfx.std.host.removeEventListener("pointerup", pointerend, true);
    gfx.std.host.removeEventListener("pointercancel", pointerend, true);
    rotationStart = undefined;
  };
}
