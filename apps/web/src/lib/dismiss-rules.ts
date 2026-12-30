"use client";

import { useEffect, useRef, type RefObject } from "react";
import * as rules from "@/vendor/survey-viewer/src/components/dismissRules";

/**
 * Dismiss rules: the one answer to "what does a press outside an open thing
 * do?", Survey's own (docs/DISMISS-RULES.md, owner ruling 2026-09-23). The
 * rules and their single registry live in the vendored Survey module
 * (vendor/survey-viewer/src/components/dismissRules.js), which the colour picker,
 * the selection quick bar and the Node dock already use; this file is its
 * typed door for the rest of Walkthru, plus a React hook.
 *
 * R1 Light popovers never block: a press outside closes the popover AND the
 *    same press does its own job (presses the other button, picks the mark).
 * R2 Bare page: a press on the page with nothing under it while a light
 *    popover is open ONLY closes the popover (no stroke, no Node, no cleared
 *    selection). Pan is exempt; wheel and two-finger gestures are untouched.
 *    The page area is the viewer's viewport, marked data-mobile-pdf-surface
 *    with data-interaction-mode ("Pan" for the Pan tool), as in Survey.
 * R3 Typing (Survey's): while you type in a field inside an open popover,
 *    the first press outside only ends the typing. Openers, fields and tools
 *    pass. NOT WIRED in Walkthru yet: no surface registers a typing field
 *    (the vendored registry's `typingField`), so today a press outside a
 *    popover's field closes the popover at once (R1). Wiring it changes how
 *    the page picker's search box and the canvas text editor dismiss, an
 *    owner call (KAL-945 review 2, finding 14).
 * R4 Dialogs and sheets block: their scrim takes the press.
 * R5 Escape closes only the topmost popover, the one opened last.
 * R6 One light popover at a time (falls out of R1).
 */

export type DismissReason = "outside" | "bare-page" | "escape" | "typing-ended" | "back";

type WatchOptions = {
  /** The popover's own area, its opener included (a press there is not outside). */
  contains: (target: Element) => boolean;
  /** Back closes with no event. */
  close: (event: Event | undefined, reason: DismissReason) => void;
  /** False when the popover handles Escape itself. */
  escape?: boolean;
};

/** A hand-rolled light popover's whole contract in one call; returns the cleanup. */
export const watchLightPopover = rules.watchLightPopover as (options: WatchOptions) => () => void;

/** R2: is this press on the bare page area (nothing under it)? */
export const isBarePagePress = rules.isBarePagePress as (event: Event) => boolean;

/** Something opened as the finger left: the click still to come is not a press outside it. */
export const swallowTrailingClick = () => rules.swallowRestOfPress({ type: "pointerup" });

export const hasOpenLightPopover = rules.hasOpenLightPopover as () => boolean;

type OpenLayer = { contains?: (target: Element) => boolean };

/**
 * Is this element inside an open layer of the one stack (a light popover, a
 * menu, a sheet, a dialog)? A menu portaled out of a dialog is one: a
 * dialog's Tab trap leaves Tab inside it to that menu. Reads the vendored
 * registry, which keeps the layers in the order they opened.
 */
export function isInsideOpenLayer(target: Element | null): boolean {
  if (!target) return false;
  const open = rules.__dismissRulesForTests.openPopovers as OpenLayer[];
  return open.some((entry) => {
    try {
      return Boolean(entry.contains?.(target));
    } catch {
      return false;
    }
  });
}

/**
 * Back left the page these are on: close every light popover, so none is still
 * up when the page comes forward again. Dialogs stay: Back asked them first
 * (lib/back-layer.ts).
 */
export function closeLightPopovers(event: Event) {
  const open = rules.__dismissRulesForTests.openPopovers as Array<{
    kind?: string;
    close: (event: Event, reason: DismissReason) => void;
  }>;
  for (const entry of [...open].reverse()) if (entry.kind !== "typing") entry.close(event, "outside");
}

/** Close the newest open menu or card, as Back does before it leaves the page. True when it closed one. */
export const closeTopLightPopover = rules.closeTopLightPopover as () => boolean;

/**
 * R2 for marks found by a geometric hit test (Select and Pan pick a stroke
 * under an SVG root that lets the press through): a press a probe claims is a
 * press on a mark, not on the bare page, so R1 applies and the mark is picked.
 */
export const registerBarePageProbe = rules.registerBarePageProbe as (
  probe: (event: PointerEvent | MouseEvent, target: Element) => boolean,
) => () => void;

// Walkthru's own on-page targets, which Survey's list doesn't name: imported
// PDF annotations, selection handles and a polyline's vertices.
registerBarePageProbe((_event, target) =>
  Boolean(target.closest("[data-pdf-imported-annotation-id], [data-selection-handle], [data-poly-vertex]")),
);

/**
 * While `open`, the popover follows the dismiss rules. `refs` are its own
 * areas (the card, a submenu, the button that opened it).
 */
export function useLightPopover(
  open: boolean,
  {
    refs,
    close,
    escape = true,
  }: {
    refs: Array<RefObject<Element | null>>;
    close: (reason: DismissReason, event: Event | undefined) => void;
    escape?: boolean;
  },
) {
  const closeRef = useRef(close);
  const refsRef = useRef(refs);
  useEffect(() => {
    closeRef.current = close;
    refsRef.current = refs;
  });
  useEffect(() => {
    if (!open) return undefined;
    return watchLightPopover({
      contains: (target) => refsRef.current.some((ref) => Boolean(ref.current?.contains(target))),
      close: (event, reason) => closeRef.current(reason, event),
      escape,
    });
  }, [open, escape]);
}

const registerLightPopover = rules.registerLightPopover as (entry: {
  close: (event: Event, reason: DismissReason) => void;
  contains?: (target: Element) => boolean;
  escape?: boolean;
  kind?: "popover" | "typing";
}) => () => void;

/**
 * R4/R5 for a modal dialog: it joins the one stack, so Escape closes only the
 * topmost thing, popover or dialog. A popover left open under a dialog no
 * longer takes the dialog's Escape, and the dialog's Escape never also closes
 * the popover under it.
 *
 * `close` is what Escape does; with no `close` the dialog keeps its own Escape
 * handler (escape: false) and nothing under it closes. The entry is kind
 * "typing" with no field: in the vendored rules that kind takes part in R5
 * only, never in R2 (a dialog's scrim already takes every press) or in the
 * R3 sweep that closes popovers when typing ends.
 */
export function registerModalLayer({
  contains,
  close,
}: {
  contains: (target: Element) => boolean;
  close?: () => void;
}): () => void {
  return registerLightPopover({
    kind: "typing",
    escape: Boolean(close),
    contains,
    close: (_event, reason) => {
      if (reason === "escape") close?.();
    },
  });
}
