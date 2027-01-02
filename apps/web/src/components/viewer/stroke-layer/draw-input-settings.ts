"use client";

import { useSyncExternalStore } from "react";

const SETTINGS_KEY = "walkthru-draw-input";
const defaults = { stylusOnly: false, holdToShape: true };
type Settings = typeof defaults;
const listeners = new Set<() => void>();
let snapshot: Settings | undefined;
const read = () => {
  if (!snapshot) {
    try {
      const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}");
      snapshot = { stylusOnly: saved.stylusOnly === true, holdToShape: saved.holdToShape !== false };
    } catch {
      snapshot = defaults;
    }
  }
  return snapshot;
};

export function setDrawInputSetting(key: keyof Settings, value: boolean) {
  snapshot = { ...read(), [key]: value };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshot));
  } catch {
    // Keep the in-session choice when storage is unavailable.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The choices now, for a word outside React (Settings' search). */
export const readDrawInputSettings = (): Readonly<Settings> => read();

export function useDrawInputSettings() {
  return useSyncExternalStore(subscribe, read, () => defaults);
}
