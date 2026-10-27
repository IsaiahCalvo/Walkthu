import { ConnectorMode } from "@blocksuite/affine/model";
import { ConnectorPathGenerator } from "@blocksuite/affine/gfx/connector";
import type { GfxController } from "@blocksuite/std/gfx";
import { NOTES_COORDINATE_LIMIT } from "./canvas-session";
import { notesViewportOrigin } from "./quadrant-boundary";
import { clampNotesConnectorCurve, NotesConnectorElementModel, notesConnectorEndpoints, notesConnectorHandleMidpoint, notesConnectorStraightBend, refreshNotesConnectorCurve, type NotesConnectorCurve, type NotesCurvePoint } from "./connector-curve";
import { isNotesCalloutLeader } from "./callout-model";

type Handle = "source" | "middle" | "target";
type Gesture = {
  pointerId: number; button: HTMLButtonElement; model: NotesConnectorElementModel;
  handle: Handle; point: NotesCurvePoint; source: NotesCurvePoint; target: NotesCurvePoint;
  midpoint: NotesCurvePoint; originals: { source: NotesConnectorElementModel["source"]; target: NotesConnectorElementModel["target"]; mode: ConnectorMode; curve: NotesConnectorCurve | undefined };
  changed: boolean;
};
const fields = ["source", "target", "mode", "walkthruCurve"] as const;
const cancellations = new WeakMap<GfxController, (pointerId?: number) => void>();

export function cancelNotesConnectorControls(gfx: GfxController, pointerId?: number) {
  cancellations.get(gfx)?.(pointerId);
}

/** Install before native cancellation compatibility can relay a pointerup. */
export function installNotesConnectorCancellation(host: HTMLElement, getGfx: () => GfxController | null, cancelDraft?: (gfx: GfxController, pointerId?: number) => void): () => void {
  const root = host.ownerDocument, page = root.defaultView;
  const cancel = (event: PointerEvent) => { const gfx = getGfx(); if (gfx) { cancelNotesConnectorControls(gfx, event.pointerId); cancelDraft?.(gfx, event.pointerId); } };
  const blur = (event: Event) => { if (event.target !== page) return; const gfx = getGfx(); if (gfx) { cancelNotesConnectorControls(gfx); cancelDraft?.(gfx); } };
  root.addEventListener("pointercancel", cancel, true);
  page?.addEventListener("blur", blur, true);
  return () => { root.removeEventListener("pointercancel", cancel, true); page?.removeEventListener("blur", blur, true); };
}

/** Three screen-sized controls scoped to this mounted Notes surface. */
export function installNotesConnectorControls(gfx: GfxController, host: HTMLElement, canEdit: () => boolean): () => void {
  const root = host.ownerDocument, page = root.defaultView, layer = root.createElement("div");
  layer.dataset.notesConnectorControls = "true";
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:12;";
  host.setAttribute("data-notes-free-connectors", "");
  const buttons = new Map<Handle, HTMLButtonElement>();
  const dots = new Map<Handle, HTMLSpanElement>();
  for (const handle of ["source", "middle", "target"] as const) {
    const button = root.createElement("button"), dot = root.createElement("span");
    button.type = "button"; button.dataset.notesConnectorControl = handle;
    button.setAttribute("aria-label", handle === "middle" ? "Drag to bend" : handle === "source" ? "Move line start" : "Move line end");
    button.title = button.getAttribute("aria-label")!;
    button.style.cssText = "position:absolute;width:24px;height:24px;padding:0;border:0;background:transparent;pointer-events:auto;touch-action:none;cursor:move;display:none;place-items:center;transform:translate(-50%,-50%);";
    dot.style.cssText = `display:block;width:${handle === "middle" ? 8 : 12}px;height:${handle === "middle" ? 8 : 12}px;margin:auto;box-sizing:border-box;border-radius:50%;border:2px solid #93bba0;background:#121b17;`;
    button.append(dot); layer.append(button); buttons.set(handle, button); dots.set(handle, dot);
  }
  host.append(layer);
  let gesture: Gesture | undefined, disposed = false, touchTargets = page?.matchMedia?.("(any-pointer: coarse)").matches ?? false;
  const selected = () => {
    const elements = gfx.selection.selectedElements;
    return canEdit() && !gfx.doc.readonly && elements.length === 1 && elements[0] instanceof NotesConnectorElementModel && !isNotesCalloutLeader(elements[0]) && elements[0].isConnected && !elements[0].isLocked() ? elements[0] : null;
  };
  const rebuild = (model: NotesConnectorElementModel) => {
    ConnectorPathGenerator.updatePath(model, null, id => gfx.getElementById(id));
    refreshNotesConnectorCurve(model);
  };
  const render = () => {
    if (disposed) return;
    const model = selected(), endpoints = model && notesConnectorEndpoints(model);
    if (!model || !endpoints) { delete layer.dataset.notesConnectorId; for (const button of buttons.values()) { button.style.display = "none"; delete button.dataset.notesConnectorId; } return; }
    layer.dataset.notesConnectorId = model.id;
    const [source, target] = endpoints;
    const midpoint = notesConnectorHandleMidpoint(model, source, target);
    const hostRect = host.getBoundingClientRect(), scaleX = hostRect.width / (host.offsetWidth || hostRect.width), scaleY = hostRect.height / (host.offsetHeight || hostRect.height);
    const points: [Handle, NotesCurvePoint][] = [["source", source], ["middle", [midpoint[0], midpoint[1]]], ["target", target]];
    const positions = points.map(([handle, point]) => ({ handle, view: gfx.viewport.toViewCoord(...point) }));
    for (const { handle, view: [x, y] } of positions) {
      const button = buttons.get(handle)!, dot = dots.get(handle)!, dotSize = handle === "middle" ? 8 : 12;
      const nearest = Math.min(...positions.filter(position => position.handle !== handle).map(position => Math.hypot(position.view[0] - x, position.view[1] - y)));
      const size = Math.max(dotSize, Math.min(touchTargets ? 44 : 24, nearest * .85));
      button.dataset.notesConnectorId = model.id;
      button.style.width = `${size / (scaleX || 1)}px`; button.style.height = `${size / (scaleY || 1)}px`;
      dot.style.width = `${dotSize / (scaleX || 1)}px`; dot.style.height = `${dotSize / (scaleY || 1)}px`;
      button.style.display = "grid"; button.style.left = `${x / (scaleX || 1)}px`; button.style.top = `${y / (scaleY || 1)}px`;
    }
  };
  const release = (current: Gesture) => {
    try { if (current.button.hasPointerCapture(current.pointerId)) current.button.releasePointerCapture(current.pointerId); } catch { /* The browser may already have released this pointer. */ }
  };
  const finish = (commit: boolean, pointerId?: number) => {
    const current = gesture;
    if (!current || pointerId !== undefined && current.pointerId !== pointerId) return;
    gesture = undefined;
    if (!commit || !current.changed || !canEdit() || gfx.doc.readonly || !current.model.isConnected) {
      current.model.source = current.originals.source; current.model.target = current.originals.target;
      current.model.mode = current.originals.mode; current.model.walkthruCurve = current.originals.curve;
    }
    gfx.doc.transact(() => { for (const field of fields) current.model.pop(field); });
    if (commit && current.changed && canEdit() && !gfx.doc.readonly) gfx.doc.captureSync();
    rebuild(current.model); release(current); render();
  };
  const cancel = (pointerId?: number) => finish(false, pointerId);
  cancellations.set(gfx, cancel);
  const boundedPoint = (point: NotesCurvePoint): NotesCurvePoint => {
    const origin = notesViewportOrigin(gfx.viewport);
    return [Math.max(origin[0], Math.min(NOTES_COORDINATE_LIMIT, point[0])), Math.max(origin[1], Math.min(NOTES_COORDINATE_LIMIT, point[1]))];
  };
  const pointerPoint = (event: PointerEvent): NotesCurvePoint => {
    // These controls are siblings of editor-host, so native pointer-rect
    // normalization does not run before their own DOM handlers.
    const rect = gfx.std.host.getBoundingClientRect();
    return gfx.viewport.toModelCoord(event.clientX - rect.left, event.clientY - rect.top);
  };
  const update = (event: PointerEvent) => {
    const current = gesture;
    if (!current || event.pointerId !== current.pointerId) return;
    if (!canEdit() || gfx.doc.readonly || selected()?.id !== current.model.id) { cancel(); return; }
    const point = pointerPoint(event);
    const dx = point[0] - current.point[0], dy = point[1] - current.point[1];
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (Math.abs(dx) + Math.abs(dy) < 1e-8 && !current.changed) return;
    current.changed = true;
    const source = current.handle === "source" ? boundedPoint([current.source[0] + dx, current.source[1] + dy]) : current.source;
    const target = current.handle === "target" ? boundedPoint([current.target[0] + dx, current.target[1] + dy]) : current.target;
    const midpoint: NotesCurvePoint = current.handle === "middle" ? [current.midpoint[0] + dx, current.midpoint[1] + dy] : current.midpoint;
    let bend: NotesConnectorCurve = [midpoint[0] - (source[0] + target[0]) / 2, midpoint[1] - (source[1] + target[1]) / 2];
    const wasCurve = current.originals.mode === ConnectorMode.Curve;
    const curved = current.handle === "middle" ? !notesConnectorStraightBend(source, target, bend) : wasCurve;
    bend = curved ? clampNotesConnectorCurve(source, target, bend, notesViewportOrigin(gfx.viewport)) : [0, 0];
    gfx.updateElement(current.model, { source: { position: source }, target: { position: target }, mode: curved ? ConnectorMode.Curve : ConnectorMode.Straight, walkthruCurve: bend });
    rebuild(current.model); render();
  };
  for (const [handle, button] of buttons) {
    button.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || gfx.keyboard.spaceKey$.peek()) return;
      const model = selected(), endpoints = model && notesConnectorEndpoints(model);
      if (!model || !endpoints) return;
      event.preventDefault(); event.stopPropagation(); cancel();
      const [source, target] = endpoints;
      const midpoint = notesConnectorHandleMidpoint(model, source, target);
      gesture = { pointerId: event.pointerId, button, model, handle, source, target, midpoint, point: pointerPoint(event), originals: { source: structuredClone(model.source), target: structuredClone(model.target), mode: model.mode, curve: model.walkthruCurve ? [...model.walkthruCurve] : undefined }, changed: false };
      gfx.doc.captureSync(); for (const field of fields) model.stash(field);
      try { button.setPointerCapture(event.pointerId); } catch { /* Synthetic input does not have an active pointer. */ }
    });
    button.addEventListener("lostpointercapture", event => cancel(event.pointerId));
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); });
  }
  const move = (event: PointerEvent) => { if (gesture?.pointerId !== event.pointerId) return; event.preventDefault(); event.stopPropagation(); update(event); };
  const up = (event: PointerEvent) => {
    if (gesture?.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation(); update(event);
    const current = gesture;
    if (current && current.handle !== "middle" && current.model.walkthruCurve && notesConnectorStraightBend(current.model.source.position!, current.model.target.position!, current.model.walkthruCurve)) gfx.updateElement(current.model, { mode: ConnectorMode.Straight, walkthruCurve: [0, 0] });
    finish(true, event.pointerId);
  };
  const pointerCancel = (event: PointerEvent) => cancel(event.pointerId);
  const blur = (event: Event) => { if (event.target === page) cancel(); };
  const keydown = (event: KeyboardEvent) => { if (event.key === "Escape" && gesture) { event.preventDefault(); event.stopPropagation(); cancel(); } };
  const pointerKind = (event: PointerEvent) => { const touch = event.pointerType === "touch"; if (touchTargets !== touch) { touchTargets = touch; render(); } };
  root.addEventListener("pointermove", move, true); root.addEventListener("pointerup", up, true); root.addEventListener("pointercancel", pointerCancel, true);
  root.addEventListener("pointerdown", pointerKind, true);
  page?.addEventListener("blur", blur, true);
  if (page) page.addEventListener("keydown", keydown, true); else root.addEventListener("keydown", keydown, true);
  const selection = gfx.selection.slots.updated.subscribe(() => { if (gesture && selected()?.id !== gesture.model.id) cancel(); render(); });
  const viewport = gfx.viewport.viewportUpdated.subscribe(render);
  const surface = gfx.surface?.elementUpdated.subscribe(render);
  const tool = gfx.tool.currentToolName$.subscribe(() => { cancel(); render(); });
  render();
  return () => {
    cancel(); disposed = true; layer.remove(); host.removeAttribute("data-notes-free-connectors");
    if (cancellations.get(gfx) === cancel) cancellations.delete(gfx);
    selection.unsubscribe(); viewport.unsubscribe(); surface?.unsubscribe(); tool();
    root.removeEventListener("pointermove", move, true); root.removeEventListener("pointerup", up, true); root.removeEventListener("pointercancel", pointerCancel, true);
    root.removeEventListener("pointerdown", pointerKind, true);
    page?.removeEventListener("blur", blur, true);
    if (page) page.removeEventListener("keydown", keydown, true); else root.removeEventListener("keydown", keydown, true);
  };
}
