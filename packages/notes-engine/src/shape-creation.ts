import { DefaultTool, ElementRendererIdentifier, Overlay, type ElementRenderer, type RoughCanvas, type SurfaceBlockComponent } from "@blocksuite/affine-block-surface";
import { ConnectorMode, LocalConnectorElementModel, LocalShapeElementModel, ShapeType } from "@blocksuite/affine-model";
import { PointLocation } from "@blocksuite/global/gfx";
import type { PointerEventState } from "@blocksuite/std";
import { BaseTool, type GfxController } from "@blocksuite/std/gfx";
import { notesViewportOrigin } from "./quadrant-boundary";
import { clampNotesSurfaceProps } from "./quadrant-geometry";
import type { NotesSubTool } from "./types";

export type NotesShapeCreationKind = Extract<NotesSubTool, "rectangle" | "ellipse" | "line" | "arrow">;
export type NotesShapeCreationOptions = {
  kind: NotesShapeCreationKind;
  getProps: () => Record<string, unknown>;
};
type Point = [number, number];
type Draft = {
  kind: NotesShapeCreationKind;
  pointerId: number;
  start: Point;
  current: Point;
  currentView: Point;
  props: Record<string, unknown>;
  dragging: boolean;
};
type PreviewModel = LocalShapeElementModel | LocalConnectorElementModel;
const MIN_DRAG_SCREEN_PX = 4;
const isConnector = (kind: NotesShapeCreationKind) => kind === "line" || kind === "arrow";

/** A native renderer model kept outside both the CRDT and the local element registry. */
class ShapeCreationPreview extends Overlay {
  private readonly model: PreviewModel;
  constructor(gfx: GfxController, connector: boolean) {
    super(gfx);
    this.model = connector ? new LocalConnectorElementModel(gfx.surface!) : new LocalShapeElementModel(gfx.surface!);
  }
  update(props: Record<string, unknown>) {
    const values = { ...props };
    delete values.type;
    Object.assign(this.model, values);
    if (this.model instanceof LocalConnectorElementModel) {
      const { source, target, x, y } = this.model;
      this.model.path = [source, target].map(endpoint => new PointLocation([endpoint.position![0] - x, endpoint.position![1] - y]));
    }
    this.refresh();
  }
  override render(ctx: CanvasRenderingContext2D, rc: RoughCanvas) {
    if (!this._renderer) return;
    const render = this.gfx.std.getOptional(ElementRendererIdentifier<ElementRenderer<PreviewModel>>(this.model.type));
    if (render) render(this.model, ctx, ctx.getTransform().translate(this.model.x, this.model.y), this._renderer, rc, this.gfx.viewport.viewportBounds);
  }
}

/** Drag-out Notes primitives; transient work reaches the document only on release. */
export class NotesShapeCreationTool extends BaseTool<NotesShapeCreationOptions> {
  static override toolName = "walkthru-shape";
  private draft: Draft | null = null;
  private preview: ShapeCreationPreview | null = null;
  private previewRenderer: SurfaceBlockComponent["renderer"] | null = null;
  private readonly stops: (() => void)[] = [];

  override activate() { this.cancel(); this.gfx.cursor$.value = "crosshair"; }
  override deactivate() { this.cancel(); this.gfx.cursor$.value = "default"; }

  private point(view: Point): Point | null {
    const position = this.gfx.viewport.toModelCoord(view[0], view[1]);
    if (!position.every(Number.isFinite)) return null;
    const bounded = clampNotesSurfaceProps("connector", { source: { position } }, notesViewportOrigin(this.gfx.viewport));
    return (bounded.source as { position: Point }).position;
  }

  private props(draft: Draft): Record<string, unknown> & { type: string } {
    const [x1, y1] = draft.start, [x2, y2] = draft.current;
    const xywh = JSON.stringify([Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)]);
    const connector = isConnector(draft.kind);
    // Native shape rendering owns the half-stroke inset inside these outer bounds.
    return clampNotesSurfaceProps(connector ? "connector" : "shape", {
      ...draft.props,
      type: connector ? "connector" : "shape",
      xywh,
      rotate: 0,
      ...(connector ? {
        mode: ConnectorMode.Straight,
        controllers: [],
        source: { position: [...draft.start] },
        target: { position: [...draft.current] },
      } : { shapeType: draft.kind === "ellipse" ? ShapeType.Ellipse : ShapeType.Rect }),
    }, notesViewportOrigin(this.gfx.viewport)) as Record<string, unknown> & { type: string };
  }

  private drawable(draft: Draft) {
    const width = Math.abs(draft.current[0] - draft.start[0]), height = Math.abs(draft.current[1] - draft.start[1]);
    const zoom = this.gfx.viewport.zoom;
    if (isConnector(draft.kind)) return Math.hypot(width, height) * zoom >= MIN_DRAG_SCREEN_PX;
    const stroke = Math.max(0, Number(draft.props.strokeWidth) || 0);
    return width * zoom >= MIN_DRAG_SCREEN_PX && height * zoom >= MIN_DRAG_SCREEN_PX && width > stroke && height > stroke;
  }

  private clearPreview() {
    if (!this.preview) return;
    this.previewRenderer?.removeOverlay(this.preview);
    this.preview.dispose();
    this.preview = null;
    this.previewRenderer = null;
  }

  private paint() {
    const draft = this.draft;
    if (!draft?.dragging || !this.drawable(draft) || !this.gfx.surface || !this.gfx.surfaceComponent) { this.clearPreview(); return; }
    if (!this.preview) {
      this.preview = new ShapeCreationPreview(this.gfx, isConnector(draft.kind));
      this.previewRenderer = (this.gfx.surfaceComponent as SurfaceBlockComponent).renderer;
      this.previewRenderer.addOverlay(this.preview);
    }
    this.preview.update(this.props(draft));
  }

  /** Session hiding and cancellation discard only draft state, without a history item. */
  cancel(pointerId?: number) {
    if (pointerId !== undefined && this.draft?.pointerId !== pointerId) return;
    this.draft = null; this.clearPreview();
  }

  override pointerDown(event: PointerEventState) {
    if (!this.active || this.doc.readonly || event.button !== 0 || event.raw.isPrimary === false) return;
    this.cancel();
    const point = this.point([event.x, event.y]);
    if (!point || !this.gfx.surface) return;
    this.draft = {
      kind: this.activatedOption.kind,
      pointerId: event.raw.pointerId,
      start: point,
      current: point,
      currentView: [event.x, event.y],
      props: { ...this.activatedOption.getProps() },
      dragging: false,
    };
  }

  override click() { if (!this.draft?.dragging) this.cancel(); }

  override dragStart(event: PointerEventState) {
    if (!this.active || this.doc.readonly || event.button !== 0 || event.raw.isPrimary === false) return;
    if (this.draft?.pointerId !== event.raw.pointerId) return;
    this.draft.dragging = true;
    this.dragMove(event);
  }

  override dragMove(event: PointerEventState) {
    const draft = this.draft;
    if (!this.active || this.doc.readonly || !draft?.dragging || draft.pointerId !== event.raw.pointerId) return;
    const point = this.point([event.x, event.y]);
    if (!point) return;
    draft.currentView = [event.x, event.y];
    draft.current = point;
    this.paint();
  }

  override dragEnd(event: PointerEventState) {
    const draft = this.draft;
    if (!draft || draft.pointerId !== event.raw.pointerId) return;
    if (!this.active || this.doc.readonly || !draft.dragging || event.raw.type === "pointercancel") { this.cancel(); return; }
    // Release can follow the last move at a different point; commit its live coordinates.
    const point = this.point([event.x, event.y]);
    if (point) draft.current = point;
    const props = point && this.drawable(draft) ? this.props(draft) : null;
    const surface = this.gfx.surface;
    this.cancel();
    if (!props || !surface) return;
    this.doc.captureSync();
    const id = surface.addElement(props);
    this.doc.captureSync();
    this.gfx.tool.setTool(DefaultTool);
    this.gfx.selection.set({ elements: [id], editing: false });
  }

  override mounted() {
    const root = this.std.host.ownerDocument, page = root.defaultView;
    const cancelled = (event: PointerEvent) => { if (this.draft?.pointerId === event.pointerId) this.cancel(); };
    const extraTouch = (event: PointerEvent) => {
      // Native DragController ends the first touch on a nonprimary second press.
      // Discard before that synthetic end, allowing the pinch to own both fingers.
      if (this.draft && event.pointerType === "touch" && event.pointerId !== this.draft.pointerId) this.cancel();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !this.active || !this.draft) return;
      event.preventDefault(); event.stopPropagation(); this.cancel();
    };
    const blur = (event: Event) => { if (event.target === page) this.cancel(); };
    // Window capture precedes the compatibility layer's document-capture up relay.
    page?.addEventListener("pointercancel", cancelled, true);
    root.addEventListener("pointercancel", cancelled, true);
    page?.addEventListener("lostpointercapture", cancelled, true);
    page?.addEventListener("pointerdown", extraTouch, true);
    page?.addEventListener("keydown", escape, true);
    page?.addEventListener("blur", blur, true);
    this.stops.push(() => {
      page?.removeEventListener("pointercancel", cancelled, true);
      root.removeEventListener("pointercancel", cancelled, true);
      page?.removeEventListener("lostpointercapture", cancelled, true);
      page?.removeEventListener("pointerdown", extraTouch, true);
      page?.removeEventListener("keydown", escape, true);
      page?.removeEventListener("blur", blur, true);
    });
    const viewport = this.gfx.viewport.viewportUpdated.subscribe(() => {
      const draft = this.draft;
      if (!draft?.dragging) return;
      const point = this.point(draft.currentView);
      if (point) { draft.current = point; this.paint(); }
    });
    this.stops.push(() => viewport.unsubscribe());
  }

  override unmounted() { this.cancel(); this.stops.splice(0).forEach(stop => stop()); }
}

export function cancelNotesShapeCreation(gfx: GfxController, pointerId?: number): void {
  const tool = gfx.tool.currentTool$.peek();
  if (tool instanceof NotesShapeCreationTool) tool.cancel(pointerId);
}
