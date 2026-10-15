import type { BlockStdScope, EventName, PointerEventState } from "@blocksuite/std";
import type { Viewport } from "@blocksuite/std/gfx";

type Point = { x: number; y: number };
type Gesture = { start: Point; last: Point };
type Motion = { start?: Point; delta: Point };
const pointerEvents = ["pointerDown", "pointerMove", "pointerUp", "pointerOut", "click", "doubleClick", "tripleClick", "dragStart", "dragMove", "dragEnd", "pan", "pinch"] as const satisfies readonly EventName[];

/** Correct the release's one-second pointer rect cache through public states. */
export function installPointerCoordinateNormalization(std: BlockStdScope, viewport: Viewport, canRun: () => boolean): () => void {
  const host = std.host, root = host.ownerDocument;
  const gestures = new Map<number, Gesture>();
  const motions = new WeakMap<PointerEvent, Motion>();
  let previousRect = host.getBoundingClientRect();
  const currentRect = () => {
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return rect;
    if (["left", "top", "width", "height"].some(key => rect[key as keyof DOMRect] !== previousRect[key as keyof DOMRect])) {
      const cached = viewport.boundingClientRect;
      if (cached.width !== rect.width || cached.height !== rect.height) {
        // Native ResizeObserver has not invalidated its size cache yet. Calling
        // onResize now mixes old rect width with live offsetWidth and consumes
        // the old camera. Keep that camera/scale until native observer delivery.
        viewport.setRect(rect.left, rect.top, rect.width, rect.height);
        return rect;
      }
      // Keep the model origin used by the previously painted sheet. Native
      // observers can invalidate width before completing their camera resize.
      const zoom = viewport.zoom;
      const center: [number, number] = [viewport.centerX + (rect.width - previousRect.width) / (2 * zoom), viewport.centerY + (rect.height - previousRect.height) / (2 * zoom)];
      viewport.onResize();
      viewport.setViewport(zoom, center, false, true);
      viewport.setRect(rect.left, rect.top, rect.width, rect.height);
    }
    previousRect = rect;
    return rect;
  };
  const motion = (event: PointerEvent): Motion => {
    const cached = motions.get(event);
    if (cached) return cached;
    const point = { x: event.clientX, y: event.clientY };
    if (event.type === "pointerdown") gestures.set(event.pointerId, { start: point, last: point });
    const gesture = gestures.get(event.pointerId);
    const result = { start: gesture?.start, delta: gesture ? { x: point.x - gesture.last.x, y: point.y - gesture.last.y } : { x: 0, y: 0 } };
    if (gesture) gesture.last = point;
    motions.set(event, result);
    return result;
  };
  const down = (event: PointerEvent) => {
    if (!canRun()) return;
    currentRect(); motion(event);
  };
  const move = (event: PointerEvent) => { if (canRun() && gestures.has(event.pointerId)) motion(event); };
  const end = (event: PointerEvent) => {
    const gesture = gestures.get(event.pointerId);
    if (!gesture) return;
    motion(event);
    // Forward, click and document drag-end dispatch separate native states for
    // this same event; retain its start until all of them have run.
    queueMicrotask(() => { if (gestures.get(event.pointerId) === gesture) gestures.delete(event.pointerId); });
  };
  host.addEventListener("pointerdown", down, true);
  root.addEventListener("pointermove", move, true);
  root.addEventListener("pointerup", end, true);
  root.addEventListener("pointercancel", end, true);
  // Native observers were installed during mount. Settle their pending camera
  // resize in this delivery, before paint or a subsequent pointer hit test.
  const observer = new ResizeObserver(() => { if (canRun()) currentRect(); });
  observer.observe(host);
  const normalize = (state: PointerEventState, name: EventName, rect: DOMRect) => {
    const raw = state.raw, recorded = motion(raw);
    state.point = { x: raw.clientX - rect.left, y: raw.clientY - rect.top };
    state.containerOffset = { x: rect.left, y: rect.top };
    if (recorded.start && Number.isFinite(state.start.x) && Number.isFinite(state.start.y)) state.start = { x: recorded.start.x - rect.left, y: recorded.start.y - rect.top };
    state.delta = name === "dragStart" || name === "click" || name === "doubleClick" || name === "tripleClick" ? { x: 0, y: 0 } : { ...recorded.delta };
  };
  // Install after native mount: public add prepends this before global tools.
  const stops = pointerEvents.map(name => std.event.add(name, context => {
    if (!canRun()) return;
    const rect = currentRect();
    if (context.has("pointerState")) normalize(context.get("pointerState"), name, rect);
    if (context.has("multiPointerState")) for (const pointer of context.get("multiPointerState").pointers) normalize(pointer, name, rect);
  }));
  return () => {
    observer.disconnect();
    stops.forEach(stop => stop());
    host.removeEventListener("pointerdown", down, true);
    root.removeEventListener("pointermove", move, true);
    root.removeEventListener("pointerup", end, true);
    root.removeEventListener("pointercancel", end, true);
    gestures.clear();
  };
}
