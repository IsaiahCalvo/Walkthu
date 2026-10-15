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
