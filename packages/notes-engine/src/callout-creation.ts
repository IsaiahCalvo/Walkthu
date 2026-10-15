import { ElementRendererIdentifier, Overlay, type ElementRenderer, type RoughCanvas, type SurfaceBlockComponent } from "@blocksuite/affine-block-surface";
import { ConnectorMode, LocalConnectorElementModel, LocalShapeElementModel, ShapeType, StrokeStyle } from "@blocksuite/affine-model";
import { ConnectorPathGenerator } from "@blocksuite/affine/gfx/connector";
import { PointLocation } from "@blocksuite/global/gfx";
import { BaseTool, type GfxController } from "@blocksuite/std/gfx";
import type { PointerEventState } from "@blocksuite/std";
import { NOTES_COORDINATE_LIMIT } from "./canvas-session";
import { notesViewportOrigin } from "./quadrant-boundary";
import { notesCalloutCreation, notesCalloutEdge, type NotesCalloutGeometry, type NotesCalloutPoint } from "./callout-geometry";

export type NotesCalloutCreationOptions = {
  getProps: () => Record<string, unknown>;
  commit: (geometry: NotesCalloutGeometry, props: Record<string, unknown>) => void;
};
type Draft = { pointerId: number; tip: NotesCalloutPoint; point: NotesCalloutPoint; view: NotesCalloutPoint; props: Record<string, unknown>; dragging: boolean };

class CalloutPreview extends Overlay {
  private readonly box: LocalShapeElementModel;
  private readonly leader: LocalConnectorElementModel;
  constructor(gfx: GfxController) {
    super(gfx);
    this.box = new LocalShapeElementModel(gfx.surface!);
    this.leader = new LocalConnectorElementModel(gfx.surface!);
  }
  update(geometry: NotesCalloutGeometry, props: Record<string, unknown>) {
    Object.assign(this.box, { xywh: JSON.stringify(geometry.box), rotate: 0, shapeType: ShapeType.Rect, strokeColor: props.stroke, strokeWidth: Math.max(1, Number(props.strokeWidth) * .7), strokeStyle: props.strokeStyle ?? StrokeStyle.Solid, fillColor: props.fillColor ?? "transparent", filled: true, rough: false });
    Object.assign(this.leader, { ...props, mode: ConnectorMode.Straight, source: { position: notesCalloutEdge(geometry.box, geometry.knee) }, target: { position: geometry.tip }, walkthruCalloutKnee: geometry.knee, rough: false });
    ConnectorPathGenerator.updatePath(this.leader, [notesCalloutEdge(geometry.box, geometry.knee), geometry.knee, geometry.tip].map(point => new PointLocation([...point])));
    this.refresh();
  }
  override render(ctx: CanvasRenderingContext2D, rc: RoughCanvas) {
    if (!this._renderer) return;
    const matrix = ctx.getTransform();
    for (const model of [this.leader, this.box]) {
      const render = this.gfx.std.getOptional(ElementRendererIdentifier<ElementRenderer<typeof model>>(model.type));
      render?.(model, ctx, matrix.translate(model.x, model.y), this._renderer, rc, this.gfx.viewport.viewportBounds);
    }
  }
}

/** Tip-first drag creation keeps every preview outside the persistent model. */
export class NotesCalloutCreationTool extends BaseTool<NotesCalloutCreationOptions> {
  static override toolName = "walkthru-callout";
  private draft: Draft | null = null;
  private preview: CalloutPreview | null = null;
  private renderer: SurfaceBlockComponent["renderer"] | null = null;
  private stops: (() => void)[] = [];
  override activate() { this.cancel(); this.gfx.cursor$.value = "crosshair"; }
  override deactivate() { this.cancel(); this.gfx.cursor$.value = "default"; }
  private point(view: NotesCalloutPoint): NotesCalloutPoint | null {
    const point = this.gfx.viewport.toModelCoord(...view), origin = notesViewportOrigin(this.gfx.viewport);
    return point.every(Number.isFinite) ? [Math.max(origin[0], Math.min(NOTES_COORDINATE_LIMIT, point[0])), Math.max(origin[1], Math.min(NOTES_COORDINATE_LIMIT, point[1]))] : null;
  }
  private geometry(draft: Draft) {
    return notesCalloutCreation(draft.tip, draft.point, notesViewportOrigin(this.gfx.viewport), 5.5 * Math.sqrt(Math.min(10, Math.max(.25, 1 / this.gfx.viewport.zoom))));
  }
  cancel(pointerId?: number) {
    if (pointerId !== undefined && this.draft?.pointerId !== pointerId) return;
    this.draft = null;
    if (this.preview) { this.renderer?.removeOverlay(this.preview); this.preview.dispose(); }
    this.preview = null; this.renderer = null;
  }
  private paint() {
    const draft = this.draft, geometry = draft && this.geometry(draft);
    if (!draft?.dragging || !geometry || !this.gfx.surfaceComponent) return;
    if (!this.preview) {
      this.preview = new CalloutPreview(this.gfx); this.renderer = (this.gfx.surfaceComponent as SurfaceBlockComponent).renderer; this.renderer.addOverlay(this.preview);
    }
    this.preview.update(geometry, draft.props);
  }
  override pointerDown(event: PointerEventState) {
    if (!this.active || this.doc.readonly || event.button !== 0 || event.raw.isPrimary === false) return;
    this.cancel(); const point = this.point([event.x, event.y]);
    if (point && this.gfx.surface) this.draft = { pointerId: event.raw.pointerId, tip: point, point, view: [event.x, event.y], props: { ...this.activatedOption.getProps() }, dragging: false };
  }
  override click() { if (!this.draft?.dragging) this.cancel(); }
  override dragStart(event: PointerEventState) {
    if (!this.active || this.doc.readonly || this.draft?.pointerId !== event.raw.pointerId) return;
    this.draft.dragging = true; this.dragMove(event);
  }
  override dragMove(event: PointerEventState) {
    const draft = this.draft;
    if (!this.active || this.doc.readonly || !draft?.dragging || draft.pointerId !== event.raw.pointerId) return;
    const point = this.point([event.x, event.y]); if (!point) return;
    draft.point = point; draft.view = [event.x, event.y]; this.paint();
  }
  override dragEnd(event: PointerEventState) {
    const draft = this.draft;
    if (!draft || draft.pointerId !== event.raw.pointerId) return;
    if (!this.active || this.doc.readonly || !draft.dragging || event.raw.type === "pointercancel") { this.cancel(); return; }
    const point = this.point([event.x, event.y]); if (point) draft.point = point;
    const geometry = point && Math.hypot(point[0] - draft.tip[0], point[1] - draft.tip[1]) >= 4 ? this.geometry(draft) : null;
    this.cancel(); if (geometry) this.activatedOption.commit(geometry, draft.props);
  }
  override mounted() {
    const root = this.std.host.ownerDocument, page = root.defaultView;
    const cancel = (event: PointerEvent) => this.cancel(event.pointerId);
    const extra = (event: PointerEvent) => { if (event.pointerType === "touch" && this.draft && event.pointerId !== this.draft.pointerId) this.cancel(); };
    const blur = (event: Event) => { if (event.target === page) this.cancel(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && this.active && this.draft) { event.preventDefault(); event.stopPropagation(); this.cancel(); } };
    page?.addEventListener("pointercancel", cancel, true); root.addEventListener("pointercancel", cancel, true);
    page?.addEventListener("lostpointercapture", cancel, true); page?.addEventListener("pointerdown", extra, true); page?.addEventListener("blur", blur, true); page?.addEventListener("keydown", key, true);
    const viewport = this.gfx.viewport.viewportUpdated.subscribe(() => { const draft = this.draft; if (!draft?.dragging) return; const point = this.point(draft.view); if (point) { draft.point = point; this.paint(); } });
    this.stops.push(() => {
      page?.removeEventListener("pointercancel", cancel, true); root.removeEventListener("pointercancel", cancel, true);
      page?.removeEventListener("lostpointercapture", cancel, true); page?.removeEventListener("pointerdown", extra, true); page?.removeEventListener("blur", blur, true); page?.removeEventListener("keydown", key, true); viewport.unsubscribe();
    });
  }
  override unmounted() { this.cancel(); this.stops.splice(0).forEach(stop => stop()); }
}

export function cancelNotesCalloutCreation(gfx: GfxController, pointerId?: number) {
  const tool = gfx.tool.currentTool$.peek(); if (tool instanceof NotesCalloutCreationTool) tool.cancel(pointerId);
}
