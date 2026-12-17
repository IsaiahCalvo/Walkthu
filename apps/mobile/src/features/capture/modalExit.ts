// iOS will not present a native Modal (or a document picker, or a camera)
// while another Modal is still dismissing: the second one never shows, or is
// dismissed along with the first one's view controller. So a menu row that
// opens one waits until the menu's own Modal is gone.
//
// Two small pieces, kept pure so they are tested without a device:
// - watchModalExit: "the Modal is gone" once, from iOS's onDismiss, or after
//   a fallback time if onDismiss never comes (Android, or a Modal that was
//   unmounted instead of hidden).
// - afterExit: one held action, run when that exit is reported.

type Timers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** How long iOS gets to report onDismiss before the exit is taken as done. */
export const MODAL_DISMISS_FALLBACK_MS = 450;

export type ModalExitWatch = {
  /** Wire to the Modal's onDismiss. */
  dismissed: () => void;
  /** The Modal opened again before it was gone: report nothing. */
  cancel: () => void;
};

/**
 * Starts watching a Modal that was just hidden (visible went false). `done`
 * runs exactly once: on iOS when onDismiss arrives (or after the fallback),
 * elsewhere on the next tick, since Android hides a Modal at once.
 */
export function watchModalExit(done: () => void, { ios, fallbackMs = MODAL_DISMISS_FALLBACK_MS, timers = realTimers }: {
  ios: boolean; fallbackMs?: number; timers?: Timers;
}): ModalExitWatch {
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    timers.clear(handle);
    done();
  };
  const handle = timers.set(finish, ios ? fallbackMs : 0);
  return {
    dismissed: finish,
    cancel: () => {
      if (over) return;
      over = true;
      timers.clear(handle);
    },
  };
}

/**
 * How long a closing menu blocks a new one at most: past this the exit is
 * taken as lost (its Modal unmounted before reporting), so menus never stay
 * shut for good. Well past the 80ms exit plus iOS's 450ms fallback.
 */
export const MODAL_CLOSING_LIMIT_MS = 1500;

/** One action held until a Modal's exit is reported. A newer hold replaces an older one. */
export function afterExit(now: () => number = Date.now) {
  let held: (() => void) | null = null;
  let closingSince: number | null = null;
  return {
    hold(action: () => void) { held = action; closingSince = now(); },
    /** The Modal is closing with no action held: still not ready to open again. */
    closing() { closingSince = now(); },
    /**
     * True while the Modal is still leaving. A menu opened now would show the
     * Modal again mid-dismissal on iOS and drop the held row action (Upload).
     */
    waiting() { return closingSince !== null && now() - closingSince < MODAL_CLOSING_LIMIT_MS; },
    /** Drop a held action (the menu opened again, so the old choice is void). */
    drop() { held = null; },
    /** The Modal is gone: run what was held, once. */
    run() {
      const action = held;
      held = null;
      closingSince = null;
      action?.();
    },
  };
}
