import { useEffect, useSyncExternalStore } from "react";

// Whether a text box is open for typing on the page, a new one included: a
// box being placed is not a mark yet, so nothing is picked to say so. The
// phone's strip shows the font row while it is (Survey's phone, KAL-992).

let open = 0;
let room: boolean | undefined;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const tell = () => {
  for (const listener of listeners) listener();
};

function change(by: 1 | -1) {
  open += by;
  tell();
}

/** Called by the cross and tick under the box: they live as long as it does. */
export function useMarkTextTyping(canMoveUpDown?: boolean) {
  useEffect(() => {
    change(1);
    return () => change(-1);
  }, []);
  useEffect(() => {
    room = canMoveUpDown;
    tell();
    return () => {
      room = undefined;
      tell();
    };
  }, [canMoveUpDown]);
}

/** False while the box open for typing is no taller than its words; undefined when none is open. */
export function useTypedBoxRoom(): boolean | undefined {
  return useSyncExternalStore(subscribe, () => room, () => undefined);
}

export function useTextTyping(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}
