// A field that takes focus while a finger is still on the glass freezes
// iPhone WebKit: it starts the keyboard mid-tap, stops painting for seconds
// and drops the next tap (KAL-968, seen when a placed Node focused its Tag on
// pointerdown). So a field that opens focused waits for the finger to lift
// and takes focus inside that touchend, which still counts as the user's
// gesture, so the keyboard comes up. It never lets the browser scroll to it
// (suite rule, the phone keyboard, step 5).

const fingersDown = new Set<number>();

function track(win: Window) {
  const flag = "__walkthruFingerTracking";
  const host = win as Window & { [flag]?: boolean };
  if (host[flag]) return;
  host[flag] = true;
  win.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "touch") fingersDown.add(event.pointerId);
    },
    true,
  );
  const lift = (event: PointerEvent) => {
    fingersDown.delete(event.pointerId);
  };
  win.addEventListener("pointerup", lift, true);
  win.addEventListener("pointercancel", lift, true);
}

if (typeof window !== "undefined") track(window);

export function fingerIsDown(): boolean {
  return fingersDown.size > 0;
}

/** Focus now, or at the lift of the finger that is down. Returns a cancel. */
export function focusAfterFingerUp(
  el: HTMLInputElement | HTMLTextAreaElement,
  win: Window = window,
): () => void {
  const focus = () => {
    if (el.isConnected) el.focus({ preventScroll: true });
  };
  if (!fingerIsDown()) {
    focus();
    return () => {};
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    win.removeEventListener("touchend", onLift, true);
    win.removeEventListener("pointerup", onLift, true);
    win.removeEventListener("touchcancel", onCancel, true);
    win.removeEventListener("pointercancel", onCancel, true);
  };
  function onLift() {
    finish();
    focus();
  }
  function onCancel() {
    finish();
  }
  // touchend first where the browser has it: WebKit raises the keyboard only
  // for a focus made inside a touch or click handler.
  win.addEventListener("touchend", onLift, true);
  win.addEventListener("pointerup", onLift, true);
  win.addEventListener("touchcancel", onCancel, true);
  win.addEventListener("pointercancel", onCancel, true);
  return finish;
}
