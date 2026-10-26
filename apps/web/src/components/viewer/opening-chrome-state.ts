"use client";
import { useSyncExternalStore } from "react";
import type { ToolId } from "./viewer-tool-catalog";

export type OpeningChromeState = {
  tool?: ToolId;
  left?: "sheets" | "search" | "bookmarks" | "history" | null;
  right?: "notes" | "media" | "audio" | "actions" | null;
};
const EMPTY: OpeningChromeState = {};
const states = new Map<string, OpeningChromeState>();
const listeners = new Set<() => void>();
export const readOpeningChrome = (id: string) => states.get(id) ?? EMPTY;
export function updateOpeningChrome(id: string, patch: OpeningChromeState) {
  states.set(id, { ...readOpeningChrome(id), ...patch });
  for (const listener of listeners) listener();
}
export function clearOpeningChrome(id: string) {
  states.delete(id);
  for (const listener of listeners) listener();
}
export function useOpeningChrome(id: string) {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => readOpeningChrome(id), () => EMPTY);
}
