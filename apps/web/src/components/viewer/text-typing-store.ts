import { useEffect, useSyncExternalStore } from "react";

// Whether a text box is open for typing on the page, a new one included: a
// box being placed is not a mark yet, so nothing is picked to say so. The
// phone's strip shows the font row while it is (Survey's phone, KAL-992).

let open = 0;
const listeners = new Set<() => void>();

function change(by: 1 | -1) {
  open += by;
  for (const listener of listeners) listener();
}

/** Called by the cross and tick under the box: they live as long as it does. */
export function useMarkTextTyping() {
  useEffect(() => {
    change(1);
    return () => change(-1);
  }, []);
}

export function useTextTyping(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open > 0,
    () => false,
  );
}
