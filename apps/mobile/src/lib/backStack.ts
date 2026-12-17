// One Back stack for the whole app (Survey src/utils/backNavigation.js,
// useBackLayer). Android's Back closes the newest thing first: a menu, then
// the top sheet or dialog (with its own close, so nothing typed is lost),
// then the screen (the plan goes Home, Settings closes), and only then does
// the app go to the background.
//
// Layers are anything laid over a screen: sheets, dialogs, menus. The screen
// slot is the one screen under them (the plan registers its own Back, which
// stops a live recording first). App.tsx installs the one hardware listener.
import { useEffect, useRef } from "react";

type Layer = { id: number; close: () => void };

const layers: Layer[] = [];
let screen: { id: number; back: () => boolean } | null = null;
let nextId = 1;

/** Put a layer on top. Returns its removal; call it when the layer closes or unmounts. */
export function pushBackLayer(close: () => void): () => void {
  const layer = { id: nextId++, close };
  layers.push(layer);
  return () => {
    const at = layers.findIndex((item) => item.id === layer.id);
    if (at >= 0) layers.splice(at, 1);
  };
}

/**
 * The screen's own Back, under every layer. Return true when it handled Back
 * (false lets the app go on, e.g. to the background on Home).
 */
export function setScreenBack(back: () => boolean): () => void {
  const entry = { id: nextId++, back };
  screen = entry;
  return () => {
    if (screen?.id === entry.id) screen = null;
  };
}

export function backLayerCount(): number {
  return layers.length;
}

export function hasScreenBack(): boolean {
  return screen !== null;
}

/** Run one Back: close the top layer, else the screen's Back. True when something handled it. */
export function handleBack(): boolean {
  const top = layers[layers.length - 1];
  if (top) {
    top.close();
    return true;
  }
  return screen ? screen.back() : false;
}

/** For tests. */
export function resetBackStack() {
  layers.length = 0;
  screen = null;
}

/**
 * Registers `close` as a Back layer while `open` is true. The newest open
 * layer is the one Back closes. `close` is read when Back comes, so it may
 * change between renders.
 */
export function useBackLayer(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    return pushBackLayer(() => latest.current());
  }, [open]);
}

/** Registers the screen's own Back while `active` is true. */
export function useScreenBack(active: boolean, back: () => boolean) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (!active) return;
    return setScreenBack(() => latest.current());
  }, [active]);
}
