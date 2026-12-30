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
  "keydown", "keyup", "input", "focusin", "focusout", "transitionrun", "transitionend", "animationstart", "animationend",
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

/**
 * Runs `run` at the end of the frame being made: after every frame callback
 * and the layout, before it is drawn. A finger moves the page in a frame
 * callback of its own, made after ours: read in ours, the bar came one frame
 * behind its mark. A box out of sight changes its size, and the browser tells
 * of that at just that moment.
 */
const atFrameEnd = new Set<() => void>();
let ticker: { box: HTMLElement; watch: ResizeObserver } | null = null;
let wide = false;

function runAtFrameEnd() {
  const due = [...atFrameEnd];
  atFrameEnd.clear();
  for (const run of due) run();
}

function atEndOfFrame(run: () => void) {
  if (typeof ResizeObserver === "undefined") {
    run();
    return;
  }
  if (!ticker?.box.isConnected) {
    ticker?.watch.disconnect();
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:fixed;top:0;left:0;height:1px;contain:strict;visibility:hidden;pointer-events:none";
    document.body.append(box);
    const watch = new ResizeObserver(runAtFrameEnd);
    watch.observe(box);
    ticker = { box, watch };
  }
  const asked = atFrameEnd.size > 0;
  atFrameEnd.add(run);
  // One change a frame: a second one would set the box back, and nothing be told.
  if (asked) return;
  wide = !wide;
  ticker.box.style.width = wide ? "2px" : "1px";
}

export function followFrames(run: () => void): FrameFollower {
  let awakeUntil = 0;
  let frame: number | null = null;
  let rest: number | null = null;
  let stopped = false;

  const runNow = () => {
    if (!stopped) run();
  };
  const cancel = () => {
    if (frame !== null) window.cancelAnimationFrame(frame);
    if (rest !== null) window.clearTimeout(rest);
    frame = rest = null;
  };
  const next = () => {
    if (stopped || frame !== null || rest !== null) return;
    if (performance.now() < awakeUntil) frame = window.requestAnimationFrame(look);
    else rest = window.setTimeout(glance, RESTING_MS);
  };
  const look = () => {
    frame = null;
    atEndOfFrame(runNow);
    next();
  };
  // At rest no frame is being made. The box out of sight would ask for one, and
  // the browser would draw the whole page again four times a second.
  const glance = () => {
    rest = null;
    runNow();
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
      atFrameEnd.delete(runNow);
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
