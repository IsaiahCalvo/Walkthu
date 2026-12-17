// Under the Survey page engine, one finger runs the tool and two fingers pan
// and pinch the plan (Survey's rule). Walkthru's own touch navigation ended
// the first finger's edit (a half-drawn stroke, a dragged Node) when a second
// finger came down (packages/shared canvas-touch-navigation.ts beginPinch);
// the engine does not know Walkthru's tools, so this does the same for it:
// a second touch, or the engine saying a zoom gesture began, sends the first
// finger's target a pointercancel, and the edit ends as any cancelled one.

type Tracked = { target: EventTarget | null; pointerId: number; isPrimary: boolean; clientX: number; clientY: number };

export type EditCancel = {
  /** Cancel every touch edit still running (the engine began a zoom gesture). */
  cancelAll: () => void;
  uninstall: () => void;
};

export function installEditCancelOnPinch(host: HTMLElement): EditCancel {
  const view = host.ownerDocument.defaultView;
  const touches = new Map<number, Tracked>();
  const cancelled = new Set<number>();
  // Our own pointercancel ends the edit, not the finger: the finger's real
  // pointerup still comes, and the finger stays counted until then.
  const ours = new WeakSet<Event>();

  const cancel = (entry: Tracked) => {
    if (cancelled.has(entry.pointerId)) return;
    cancelled.add(entry.pointerId);
    const Pointer = view?.PointerEvent;
    if (!Pointer || !entry.target) return;
    const event = new Pointer("pointercancel", {
      pointerId: entry.pointerId,
      pointerType: "touch",
      isPrimary: entry.isPrimary,
      clientX: entry.clientX,
      clientY: entry.clientY,
      bubbles: true,
    });
    ours.add(event);
    entry.target.dispatchEvent(event);
  };
  const cancelAll = () => {
    for (const entry of touches.values()) cancel(entry);
  };
  const down = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    if (touches.size >= 1) cancelAll();
    touches.set(event.pointerId, {
      target: event.target,
      pointerId: event.pointerId,
      isPrimary: event.isPrimary,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  };
  const move = (event: PointerEvent) => {
    const entry = touches.get(event.pointerId);
    if (!entry) return;
    entry.clientX = event.clientX;
    entry.clientY = event.clientY;
  };
  const end = (event: PointerEvent) => {
    if (ours.has(event)) return;
    touches.delete(event.pointerId);
    cancelled.delete(event.pointerId);
  };
  host.addEventListener("pointerdown", down, true);
  host.addEventListener("pointermove", move, true);
  view?.addEventListener("pointerup", end, true);
  view?.addEventListener("pointercancel", end, true);
  return {
    cancelAll,
    uninstall: () => {
      host.removeEventListener("pointerdown", down, true);
      host.removeEventListener("pointermove", move, true);
      view?.removeEventListener("pointerup", end, true);
      view?.removeEventListener("pointercancel", end, true);
      touches.clear();
      cancelled.clear();
    },
  };
}
