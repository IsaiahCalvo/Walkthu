/*
 * Which input the user is USING right now: "mouse", "pen" or "touch", kept on
 * <html data-input-kind>. Survey reads the same thing (hooks/useInputModality.js)
 * to size a grabber's invisible hit pad: a pen gets 32px, a finger 44px and a
 * mouse a few px round the dot (src/utils/handleHitPad.js). The device's main
 * pointer is not enough: a touch laptop's media query says "fine" but its
 * finger still needs 44px, and a pen on a Windows tablet reads as "fine" too.
 * markup-chrome.css falls back to the (pointer: coarse) media query until the
 * first press or hover sets this.
 */
export type InputKind = "mouse" | "pen" | "touch";

export const INPUT_KIND_ATTRIBUTE = "data-input-kind";

export function inputKindFromPointerType(pointerType: string): InputKind | null {
  if (pointerType === "mouse" || pointerType === "pen" || pointerType === "touch") {
    return pointerType;
  }
  return null;
}

/**
 * Starts tracking the input in use on `root` (default: <html>). Pen hover
 * counts, as a pen tablet shows a cursor before the tip touches. Returns a
 * function that stops tracking.
 */
export function installInputKindTracker(
  target: Pick<Window, "addEventListener" | "removeEventListener"> = window,
  root: HTMLElement = document.documentElement,
): () => void {
  const onPointer = (event: Event) => {
    const kind = inputKindFromPointerType((event as PointerEvent).pointerType ?? "");
    if (kind && root.getAttribute(INPUT_KIND_ATTRIBUTE) !== kind) {
      root.setAttribute(INPUT_KIND_ATTRIBUTE, kind);
    }
  };
  const options: AddEventListenerOptions = { capture: true, passive: true };
  target.addEventListener("pointerdown", onPointer, options);
  target.addEventListener("pointermove", onPointer, options);
  return () => {
    target.removeEventListener("pointerdown", onPointer, options);
    target.removeEventListener("pointermove", onPointer, options);
  };
}
