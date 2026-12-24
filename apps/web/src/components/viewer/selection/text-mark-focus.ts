import { useSyncExternalStore } from "react";
import type { TextMarkupKind } from "@/lib/text-markup";

/**
 * What the tool settings row and the row of text marks under it share: the
 * mark whose paint is being set, the colour dot that asked for the picker, and
 * where the second row goes.
 */
type TextMarkFocus = {
  kind: TextMarkupKind;
  picker: { anchor: HTMLElement } | null;
  slot: HTMLElement | null;
  /** Words are picked on a sheet now. */
  wordsPicked: boolean;
};

let state: TextMarkFocus = { kind: "highlight", picker: null, slot: null, wordsPicked: false };
const listeners = new Set<() => void>();

function set(patch: Partial<TextMarkFocus>) {
  if ((Object.keys(patch) as (keyof TextMarkFocus)[]).every((key) => state[key] === patch[key])) return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const read = () => state;

export const useTextMarkFocus = () => useSyncExternalStore(subscribe, read, read);

export const focusTextMark = (kind: TextMarkupKind) => set({ kind });
export const openTextMarkPicker = (kind: TextMarkupKind, anchor: HTMLElement) => set({ kind, picker: { anchor } });
/** A picker that has been asked for once must not open again with the next row. */
export const settleTextMarkPicker = () => set({ picker: null });
export const setWordsPicked = (wordsPicked: boolean) => set({ wordsPicked });
export const setTextMarkRowSlot = (slot: HTMLElement | null) => set({ slot });
