// iOS presents one native Modal at a time. A Modal asked to open in the same
// commit that another is closing is "presented while dismissing": it may never
// show, or leave the tab bar frozen. So a step that opens the next Modal (a
// sheet, a confirm, the camera) waits until the first one is really gone:
// on iOS its onDismiss, which fires once UIKit has dismissed it; elsewhere
// (Android has no onDismiss, and no such limit) one frame later. A fallback
// timer runs the step if onDismiss never comes, so nothing is lost.
//
// Use it inside a component that owns a Modal:
//   const exit = useRef(createModalExitGate({ waitsForDismiss: Platform.OS === "ios" })).current;
//   <Modal visible={open} onDismiss={exit.dismissed} ...>
//   close: setOpen(false); exit.wait(() => openTheNextThing());
// Opening the same Modal again before it has gone: exit.cancel().

export const MODAL_EXIT_FALLBACK_MS = 500;

export type ModalExitGate = {
  /** Runs `step` once the Modal has gone. A newer step replaces an older one. */
  wait(step: () => void): void;
  /** The Modal's onDismiss (iOS). */
  dismissed(): void;
  /** Drops the waiting step (the Modal opened again). */
  cancel(): void;
};

type Timers = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  nextFrame: (fn: () => void) => unknown;
};

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  nextFrame: (fn) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => fn()) : setTimeout(fn, 16)),
};

export function createModalExitGate({
  waitsForDismiss,
  fallbackMs = MODAL_EXIT_FALLBACK_MS,
  timers = realTimers,
}: {
  /** True on iOS: wait for the Modal's onDismiss. */
  waitsForDismiss: boolean;
  fallbackMs?: number;
  timers?: Timers;
}): ModalExitGate {
  let pending: (() => void) | null = null;
  let fallback: unknown = null;
  // onDismiss may come before wait() (the sheet's own exit is reported after
  // the Modal flips): remember it for the next wait.
  let gone = false;

  const clear = () => {
    if (fallback !== null) timers.clearTimeout(fallback);
    fallback = null;
  };
  const flush = () => {
    clear();
    const step = pending;
    pending = null;
    step?.();
  };

  return {
    wait(step) {
      pending = step;
      clear();
      if (!waitsForDismiss) {
        timers.nextFrame(() => {
          if (pending === step) flush();
        });
        return;
      }
      if (gone) {
        gone = false;
        // Still one frame, so the next Modal is never in the closing commit.
        timers.nextFrame(() => {
          if (pending === step) flush();
        });
        return;
      }
      fallback = timers.setTimeout(flush, fallbackMs);
    },
    dismissed() {
      if (pending) flush();
      else gone = true;
    },
    cancel() {
      clear();
      pending = null;
      gone = false;
    },
  };
}
