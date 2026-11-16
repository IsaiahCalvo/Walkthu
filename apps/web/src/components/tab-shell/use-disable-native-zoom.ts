"use client";

import { useEffect } from "react";

export function useDisableNativeZoom() {
  useEffect(() => {
    // PDF and Notes handle their canvas zoom before these bubbling listeners.
    // Suppress browser zoom without interrupting either surface's handlers.
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    }

    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (
        event.key === "0" ||
        event.key === "+" ||
        event.key === "-" ||
        event.key === "=" ||
        event.key === "_"
      ) {
        event.preventDefault();
      }
    }

    function onGesture(event: Event) {
      event.preventDefault();
    }

    function onTouch(event: TouchEvent) {
      if (event.touches.length > 1) event.preventDefault();
    }

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("gesturestart", onGesture, { passive: false });
    window.addEventListener("gesturechange", onGesture, { passive: false });
    window.addEventListener("gestureend", onGesture, { passive: false });
    // Safari can ignore viewport zoom limits. Keep its multi-touch default
    // from taking over while canvas handlers retain the same touch events.
    window.addEventListener("touchstart", onTouch, { passive: false });
    window.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gesturestart", onGesture);
      window.removeEventListener("gesturechange", onGesture);
      window.removeEventListener("gestureend", onGesture);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
    };
  }, []);
}
