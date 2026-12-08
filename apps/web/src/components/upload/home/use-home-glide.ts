"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import {
  boxOf,
  canGlide,
  fadeIn,
  glideBy,
  playExitGhost,
  stopGlide,
  type Box,
} from "@/lib/layout-glide";
import { MOTION_MS } from "@/lib/motion";

/**
 * Home's list never jumps (owner 2026-12-02; SUITE-RULES Motion, collapse).
 * When the results change (search, a filter, a page of more, a removed
 * walkthrough) or something above them comes or goes (a notice, the bulk
 * actions wrapping the header on a phone, the list header), React lays the
 * page out once and this plays the change as one glide:
 *
 *  - the list card slides from where it was drawn to its new place;
 *  - each walkthrough that stays slides from its old spot to its new one,
 *    inside the card; a new one fades in;
 *  - a notice that comes fades in; one that goes stays drawn, lifeless,
 *    where it was while it fades out (no room taken, so the card below
 *    rises into its place at the same time);
 *  - a switch between List and Grid, or to an empty or searching state,
 *    fades the new results in instead of sliding every card.
 *
 *  - the page head's buttons and search field (`data-home-control`) slide
 *    to their new places when Select mode swaps buttons in or out (the
 *    search field moved ~128px in one frame, tester on PR 902); a button
 *    that comes fades in, and one that goes (Share and Delete, on leaving
 *    Select mode) stays drawn where it was while it fades out on the menu
 *    exit time, so it never just vanishes (tester on PR 910).
 *
 * Mark walkthroughs `data-home-card={id}` and notices `data-home-notice`.
 * The snapshot is read while React renders the change, before it commits,
 * so it is the layout on screen. Reduce motion, or no Web Animations: the
 * page changes at once, as before.
 */
type Snapshot = {
  key: string;
  results: string;
  section: Box | null;
  cards: Map<string, Box>;
  notices: Map<string, { node: HTMLElement; rect: DOMRect }>;
  controls: Map<string, { node: HTMLElement; rect: DOMRect }>;
};

export function useHomeGlide({
  mainRef,
  sectionRef,
  resultsRef,
  glideKey,
  resultsKind,
}: {
  mainRef: RefObject<HTMLElement | null>;
  sectionRef: RefObject<HTMLElement | null>;
  resultsRef: RefObject<HTMLElement | null>;
  /** Changes whenever anything that moves the list changes. */
  glideKey: string;
  /** "list", "grid", "empty", ... : a change fades instead of sliding. */
  resultsKind: string;
}) {
  const committedKey = useRef(glideKey);
  const committedResults = useRef(resultsKind);
  const pending = useRef<Snapshot | null>(null);

  if (glideKey !== committedKey.current && pending.current?.key !== glideKey) {
    const main = mainRef.current;
    pending.current = main && canGlide(main) ? snapshot(main, sectionRef.current, glideKey, committedResults.current) : null;
  }

  useLayoutEffect(() => {
    committedKey.current = glideKey;
    committedResults.current = resultsKind;
    const before = pending.current;
    pending.current = null;
    const main = mainRef.current;
    if (!before || before.key !== glideKey || !main) return;

    for (const { node, rect } of before.notices.values()) {
      if (!node.isConnected) playExitGhost(node, main, rect, MOTION_MS.collapse);
    }
    for (const notice of main.querySelectorAll<HTMLElement>("[data-home-notice]:not([data-exit-ghost])")) {
      if (!before.notices.has(notice.dataset.homeNotice ?? "")) fadeIn(notice, MOTION_MS.collapse);
    }

    for (const { node, rect } of before.controls.values()) {
      if (!node.isConnected) playExitGhost(node, main, rect, MOTION_MS.menuExit);
    }
    const controls = Array.from(main.querySelectorAll<HTMLElement>("[data-home-control]:not([data-exit-ghost])"));
    controls.forEach(stopGlide);
    const controlsNow = controls.map((control) => [control, boxOf(control)] as const);
    for (const [control, now] of controlsNow) {
      const from = before.controls.get(control.dataset.homeControl ?? "")?.rect;
      if (from) glideBy(control, from.left - now.left, from.top - now.top, MOTION_MS.collapse);
      else fadeIn(control, MOTION_MS.collapse);
    }

    const section = sectionRef.current;
    const cards = Array.from(main.querySelectorAll<HTMLElement>("[data-home-card]"));
    // Measure the new layout at rest: a glide still running is not the slot.
    if (section) stopGlide(section);
    cards.forEach(stopGlide);
    // Every slot is read before any glide starts, so none is read mid-glide.
    const sectionNow = section ? boxOf(section) : null;
    const cardsNow = cards.map((card) => [card, boxOf(card)] as const);
    const shift: Box =
      sectionNow && before.section
        ? { left: before.section.left - sectionNow.left, top: before.section.top - sectionNow.top }
        : { left: 0, top: 0 };
    if (section) glideBy(section, shift.left, shift.top, MOTION_MS.collapse);

    if (before.results !== resultsKind) {
      const results = resultsRef.current;
      if (results) fadeIn(results, MOTION_MS.panel);
      return;
    }
    for (const [card, now] of cardsNow) {
      const from = before.cards.get(card.dataset.homeCard ?? "");
      // Inside the card, so the card's own shift is already on it.
      if (from) {
        glideBy(card, from.left - now.left - shift.left, from.top - now.top - shift.top, MOTION_MS.collapse);
      } else {
        fadeIn(card, MOTION_MS.collapse);
      }
    }
  }, [glideKey, resultsKind, mainRef, sectionRef, resultsRef]);
}

function snapshot(
  main: HTMLElement,
  section: HTMLElement | null,
  key: string,
  results: string,
): Snapshot {
  // Where each thing is drawn now, a running glide included, so a second
  // change mid-glide hands over from there.
  const cards = new Map<string, Box>();
  for (const card of main.querySelectorAll<HTMLElement>("[data-home-card]")) {
    cards.set(card.dataset.homeCard ?? "", boxOf(card));
  }
  const notices = new Map<string, { node: HTMLElement; rect: DOMRect }>();
  for (const notice of main.querySelectorAll<HTMLElement>("[data-home-notice]:not([data-exit-ghost])")) {
    notices.set(notice.dataset.homeNotice ?? "", { node: notice, rect: notice.getBoundingClientRect() });
  }
  const controls = new Map<string, { node: HTMLElement; rect: DOMRect }>();
  for (const control of main.querySelectorAll<HTMLElement>("[data-home-control]:not([data-exit-ghost])")) {
    controls.set(control.dataset.homeControl ?? "", { node: control, rect: control.getBoundingClientRect() });
  }
  return { key, results, section: section ? boxOf(section) : null, cards, notices, controls };
}
