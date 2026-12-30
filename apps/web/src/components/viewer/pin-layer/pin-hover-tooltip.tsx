"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useFloating, autoUpdate, flip, offset, FloatingPortal } from "@floating-ui/react";
import { HOVER_TOOLTIP_CLASS } from "./popup-styles";

const HOVER_DELAY_MS = 300; // D-39 verbatim

export type PinHoverTooltipProps = {
  pinElement: HTMLElement | null;
  visible: boolean; // false when popup is open or pin is dragging (D-39 suppression)
  title: string;
  mediaCount: number;
};

// One for every Node on the walk, so it costs nothing until a Node is hovered.
export const PinHoverTooltip = memo(function PinHoverTooltip({
  pinElement,
  visible,
  title,
  mediaCount,
}: PinHoverTooltipProps) {
  const [show, setShow] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hover detection on the pin element.
  useEffect(() => {
    if (!pinElement || !visible) {
      let cancelled = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      queueMicrotask(() => {
        if (!cancelled) setShow(false);
      });
      return () => {
        cancelled = true;
      };
    }

    function onEnter() {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setShow(true), HOVER_DELAY_MS);
    }

    function onLeave() {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setShow(false);
    }

    pinElement.addEventListener("pointerenter", onEnter);
    pinElement.addEventListener("pointerleave", onLeave);
    return () => {
      pinElement.removeEventListener("pointerenter", onEnter);
      pinElement.removeEventListener("pointerleave", onLeave);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pinElement, visible]);

  if (!show || !visible) return null;

  // Copy: D-39 / UI-SPEC §Copywriting §"Pin hover-preview tooltip".
  // 0 media → title only; 1 → "{title} · 1 media"; N → "{title} · {N} media"
  const text =
    mediaCount === 0
      ? title
      : mediaCount === 1
        ? `${title} · 1 media`
        : `${title} · ${mediaCount} media`;

  return <HoverChip pinElement={pinElement} text={text} />;
});

function HoverChip({ pinElement, text }: { pinElement: HTMLElement | null; text: string }) {
  const { refs, floatingStyles } = useFloating({
    open: true,
    whileElementsMounted: autoUpdate,
    placement: "top",
    middleware: [offset(8), flip({ padding: 8 })],
    elements: { reference: pinElement },
  });
  const setFloatingRef = useCallback(
    (element: HTMLDivElement | null) => {
      refs.setFloating(element);
    },
    [refs],
  );

  return (
    <FloatingPortal>
      <div
        ref={setFloatingRef}
        style={floatingStyles}
        className={HOVER_TOOLTIP_CLASS}
        data-testid="pin-hover-tooltip"
      >
        {text}
      </div>
    </FloatingPortal>
  );
}
