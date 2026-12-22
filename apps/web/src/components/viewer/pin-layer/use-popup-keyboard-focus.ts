import { useLayoutEffect, useRef } from "react";

function usingKeyboard() {
  return document.documentElement.dataset.focusRing === "keyboard";
}

/**
 * Enter on a Node opens its card with focus in the Tag, and closing the card
 * puts focus back on the Node (#705). The card is drawn far from the Node in
 * the page, so Tab reached it only after every control in between. Only for a
 * keyboard user: a press must not raise a phone's keyboard.
 */
export function usePopupKeyboardFocus(
  /** The drawn card; null until its portal has put it in the page. */
  card: HTMLElement | null,
  nodeId: string,
  pinElement: HTMLElement | null,
) {
  const pinRef = useRef(pinElement);
  useLayoutEffect(() => {
    pinRef.current = pinElement;
  }, [pinElement]);

  useLayoutEffect(() => {
    if (!card) return;
    if (usingKeyboard() && pinRef.current && document.activeElement === pinRef.current) {
      card.querySelector<HTMLElement>('input[aria-label="Tag"]')?.focus({ preventScroll: true });
    }
    // Escape in the Tag or Location leaves the field before it closes the
    // card, so where the key landed counts, not what has focus by then.
    let escapedInside = false;
    const onKeyDown = (event: KeyboardEvent) => {
      escapedInside = event.key === "Escape" && card.contains(event.target as Element | null);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const pin = pinRef.current;
      if (!usingKeyboard() || !pin?.isConnected) return;
      const lostFocus = escapedInside && document.activeElement === document.body;
      if (lostFocus || card.contains(document.activeElement)) pin.focus({ preventScroll: true });
    };
  }, [card, nodeId]);
}
