// The Laser pointer's on/off switch (Nightly "laser-pointer"), kept outside
// React like the Ruler's (ruler.ts), so a switch in the tool bar and the
// laser layer on the rail read the same state.
//
// Only used with Nightly "suite-match", where the switch moves from the left
// rail into the tool bar's Draw row (suite-tool-groups.ts). With that flag
// off the rail keeps its own local state, exactly as before.
import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();

export function isLaserOn(): boolean {
  return on;
}

export function setLaserOn(next: boolean) {
  const value = Boolean(next);
  if (value === on) return;
  on = value;
  listeners.forEach((fn) => fn());
}

export function toggleLaser() {
  setLaserOn(!on);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useLaserOn = () => useSyncExternalStore(subscribe, isLaserOn, () => false);
