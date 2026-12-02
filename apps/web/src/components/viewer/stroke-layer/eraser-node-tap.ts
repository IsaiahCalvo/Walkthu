/** How far a finger or mouse may drift and still count as a tap, in screen px. */
export const ERASER_TAP_SLOP_PX = 8;

export function isEraserTap(
  start: { x: number; y: number },
  endX: number,
  endY: number,
): boolean {
  return Math.hypot(endX - start.x, endY - start.y) <= ERASER_TAP_SLOP_PX;
}

/** The Node drawn at a screen point, even when a drawing layer covers it. */
export function nodeUnderPoint(clientX: number, clientY: number): HTMLElement | null {
  if (typeof document === "undefined" || typeof document.elementsFromPoint !== "function") {
    return null;
  }
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const node = el.closest<HTMLElement>("[data-pin-id]");
    if (node) return node;
  }
  return null;
}

/**
 * If the tap's own click never comes (a cancelled tap, a browser that sends
 * none), the Node still gets it after this long.
 */
export const ERASER_TAP_CLICK_WAIT_MS = 500;

export type EraserNodeTap = {
  /** Holds a Node a Full Eraser tap landed on, until the tap's click. */
  hold(node: HTMLElement): void;
  /** On the tap's click: passes it to the held Node. True if there was one. */
  passOn(): boolean;
  /** Forgets a held Node without clicking it. */
  cancel(): void;
};

/**
 * A Full Eraser tap on a Node opens its delete dialog on the tap's own click,
 * never on pointer-up (#583). On touch the click follows pointer-up and is
 * aimed at whatever is under the finger by then, so a dialog opened on
 * pointer-up took that click on "Delete Node" or "Keep Node".
 */
export function createEraserNodeTap(
  timers: Pick<typeof globalThis, "setTimeout" | "clearTimeout"> = globalThis,
): EraserNodeTap {
  let held: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    const node = held;
    held = null;
    return node;
  };
  return {
    hold(node) {
      clear();
      held = node;
      timer = timers.setTimeout(() => {
        clear()?.click();
      }, ERASER_TAP_CLICK_WAIT_MS);
    },
    passOn() {
      const node = clear();
      if (!node) return false;
      node.click();
      return true;
    },
    cancel() {
      clear();
    },
  };
}
