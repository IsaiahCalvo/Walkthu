type NotesPointerCompatibilityOptions = {
  canRun?: () => boolean;
  getNativeHost?: () => HTMLElement | null;
  hasNativeInteraction?: () => boolean;
};

/** End owned native gestures through their public pointer end paths. */
export function installPointerCancelCompatibility(host: HTMLElement, options: NotesPointerCompatibilityOptions = {}): () => void {
  const root = host.ownerDocument;
  const page = root.defaultView;
  const owned = new Map<number, { last: PointerEvent; captured?: HTMLElement }>();
  const canRun = () => host.isConnected && (options.canRun?.() ?? true);
  const nativeInteraction = () => options.hasNativeInteraction?.() ?? false;
  const releaseCapture = (id: number, gesture: { captured?: HTMLElement }) => {
    const captured = gesture.captured;
    if (!captured) return;
    gesture.captured = undefined;
    try { if (captured.hasPointerCapture(id)) captured.releasePointerCapture(id); } catch { /* The browser may already have ended this pointer. */ }
  };
  const capture = (id: number, gesture: { last: PointerEvent; captured?: HTMLElement }) => {
    // Native resize/rotate starts during the down handler; native move starts
    // during the first move. Wait for those handlers, preserving text selection.
    queueMicrotask(() => {
      if (owned.get(id) !== gesture || !canRun() || !nativeInteraction() || gesture.captured) return;
      const native = options.getNativeHost?.();
      if (!native?.isConnected || typeof native.setPointerCapture !== "function") return;
      try { native.setPointerCapture(id); gesture.captured = native; } catch { /* Synthetic input and already released pointers cannot be captured. */ }
    });
  };
  const down = (event: PointerEvent) => {
    if (!event.isPrimary || !canRun()) return;
    const gesture = { last: event };
    owned.set(event.pointerId, gesture);
    capture(event.pointerId, gesture);
  };
  const move = (event: PointerEvent) => {
    const gesture = owned.get(event.pointerId);
    if (!gesture) return;
    gesture.last = event;
    capture(event.pointerId, gesture);
  };
  const nativeEnd = (event: PointerEvent, destination: HTMLElement | Document) => {
    const Pointer = page?.PointerEvent;
    if (!Pointer) return;
    destination.dispatchEvent(new Pointer("pointerup", {
      pointerId: event.pointerId, pointerType: event.pointerType,
      isPrimary: event.isPrimary, clientX: event.clientX, clientY: event.clientY,
      screenX: event.screenX, screenY: event.screenY,
      button: event.button, buttons: 0, pressure: 0,
      width: event.width, height: event.height, tiltX: event.tiltX, tiltY: event.tiltY,
      twist: event.twist, tangentialPressure: event.tangentialPressure,
      altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey,
      bubbles: destination !== root, composed: true,
    }));
  };
  const finish = (event: PointerEvent, cancelled: boolean) => {
    const gesture = owned.get(event.pointerId);
    if (!gesture) return;
    owned.delete(event.pointerId);
    const native = nativeInteraction() ? options.getNativeHost?.() ?? gesture.captured : undefined;
    releaseCapture(event.pointerId, gesture);
    if (!canRun()) return;
    if (native?.isConnected) {
      // ResizeController listens only on std.host. A real captured release gets
      // there naturally; relay an outside release or cancellation to that host.
      if (cancelled || !event.composedPath().includes(native)) nativeEnd(event, native);
    } else if (cancelled) {
      // Drawing ends on the document. A synthetic host up would also run native
      // ClickController and could create a phantom dot for a cancelled pen tap.
      nativeEnd(event, root);
    }
  };
  const up = (event: PointerEvent) => finish(event, false);
  const cancel = (event: PointerEvent) => finish(event, true);
  const lost = (event: PointerEvent) => {
    if (owned.get(event.pointerId)?.captured === event.target) finish(event, true);
  };
  const blur = (event: Event) => {
    // Window capture also sees a rich-text editable losing focus when the user
    // starts drawing. Only the window itself losing focus ends its pointers.
    if (event.target !== page) return;
    for (const gesture of [...owned.values()]) finish(gesture.last, true);
  };
  host.addEventListener("pointerdown", down, true);
  root.addEventListener("pointermove", move, true);
  root.addEventListener("pointerup", up, true);
  root.addEventListener("pointercancel", cancel, true);
  root.addEventListener("lostpointercapture", lost, true);
  page?.addEventListener?.("blur", blur, true);
  return () => {
    host.removeEventListener("pointerdown", down, true);
    root.removeEventListener("pointermove", move, true);
    root.removeEventListener("pointerup", up, true);
    root.removeEventListener("pointercancel", cancel, true);
    root.removeEventListener("lostpointercapture", lost, true);
    page?.removeEventListener?.("blur", blur, true);
    // Removing compatibility never manufactures input. The owning session ends
    // an active gesture before hiding or disposing its native view.
    for (const [id, gesture] of owned) releaseCapture(id, gesture);
    owned.clear();
  };
}
