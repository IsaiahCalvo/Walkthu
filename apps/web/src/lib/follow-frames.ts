/**
 * Keeps a floating bar or card beside a thing on the page: `run` is called in
 * every frame while something may be moving, from the next frame on, and rests
 * when nothing is.
 *
 * The plan moves by a transform that sends no event of its own, so these bars
 * used to look again in every frame for as long as they stood there. On a full
 * page that kept a third of a processor busy for a picked mark that nobody
 * touched, and drained a phone.
 */

/** How long after the last sign of movement to go on, longer than any glide. */
const AWAKE_MS = 700;
/** At rest: a look now and then, for a change that gave no sign. */
const RESTING_MS = 250;

const SIGNS = [
  "pointerdown", "pointermove", "pointerup", "pointercancel", "wheel", "touchmove", "scroll",
  "keydown", "keyup", "input", "focusin", "transitionrun", "transitionend", "animationstart", "animationend",
] as const;

export type FrameFollower = {
  /** Something moved: look in every frame again. */
  wake: () => void;
  stop: () => void;
};

const running = new Set<() => void>();

/**
 * Every bar and card looks again, now: a glide was just set back within this
 * frame, after they had read where their mark stands.
 */
export function followersLookNow() {
  for (const run of [...running]) run();
}

export function followFrames(run: () => void): FrameFollower {
  let awakeUntil = 0;
  let frame: number | null = null;
  let rest: number | null = null;
  let stopped = false;

  const cancel = () => {
    if (frame !== null) window.cancelAnimationFrame(frame);
    if (rest !== null) window.clearTimeout(rest);
    frame = rest = null;
  };
  const next = () => {
    if (stopped || frame !== null || rest !== null) return;
    if (performance.now() < awakeUntil) frame = window.requestAnimationFrame(look);
    else rest = window.setTimeout(look, RESTING_MS);
  };
  const look = () => {
    frame = rest = null;
    run();
    next();
  };
  const wake = () => {
    awakeUntil = performance.now() + AWAKE_MS;
    if (rest !== null) {
      window.clearTimeout(rest);
      rest = null;
    }
    next();
  };

  for (const sign of SIGNS) window.addEventListener(sign, wake, { capture: true, passive: true });
  window.addEventListener("resize", wake);
  window.visualViewport?.addEventListener("resize", wake);
  window.visualViewport?.addEventListener("scroll", wake);
  running.add(run);
  wake();
  return {
    wake,
    stop: () => {
      stopped = true;
      running.delete(run);
      cancel();
      for (const sign of SIGNS) window.removeEventListener(sign, wake, { capture: true });
      window.removeEventListener("resize", wake);
      window.visualViewport?.removeEventListener("resize", wake);
      window.visualViewport?.removeEventListener("scroll", wake);
    },
  };
}

/** The plan's own movement: every box from `from` up to the viewer, whose transform moves it. */
export function onCameraMove(from: Element, moved: () => void): () => void {
  if (typeof MutationObserver === "undefined") return () => {};
  const observer = new MutationObserver(moved);
  for (let node: Element | null = from; node; node = node.parentElement) {
    observer.observe(node, { attributes: true, attributeFilter: ["style", "transform"] });
    if (node.matches('[data-testid="viewer-viewport"]')) break;
  }
  return () => observer.disconnect();
}
