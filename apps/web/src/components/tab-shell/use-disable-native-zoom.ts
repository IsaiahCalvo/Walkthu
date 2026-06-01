"use client";

import { useEffect } from "react";

export function useDisableNativeZoom() {
  useEffect(() => {
    // The viewer owns zoom math; native browser zoom desynchronizes canvas,
    // popup, and pin coordinates.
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

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("gesturestart", onGesture);
    window.addEventListener("gesturechange", onGesture);
    window.addEventListener("gestureend", onGesture);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gesturestart", onGesture);
      window.removeEventListener("gesturechange", onGesture);
      window.removeEventListener("gestureend", onGesture);
    };
  }, []);
}
