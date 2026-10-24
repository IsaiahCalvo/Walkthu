"use client";
// Pan/text hover and press lifecycle from Survey's PdfjsViewerContainer.
// The host uses a transformed viewport and keeps its own annotation hit paths.
import {useEffect} from 'react';
import {WALKTHROUGH_VIEWER_INTERACTION_EVENT} from '@/lib/walkthrough-events';
import {hasPanAnnotationAtPoint} from './stroke-layer/pan-annotation-hit';
import {PAN_TEXT_HOVER_MS,PAN_TEXT_LEAVE_GRACE_MS,PAN_TEXT_CLICK_SLOP_PX,hasLivePdfTextSelection,isPanTextTarget,panTextLeaveWaits,resolvePanTextHover,resolvePanTextSelectionChange} from './survey/utils/panTextSelect.js';
export function useSurveyPanTextSelection({viewportRef,enabled}) {
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !enabled) return undefined;
    let state = 'off';
    let spaceHeld = false;
    const markAt = event => hasPanAnnotationAtPoint(el, event);
    let timer = 0;
    let overText = false;
    let press = null;
    // The rest timer uses the same live page geometry as pointer events,
    // even when PDF glyphs sit above a saved mark or the event has no target.
    let lastPoint = null;
    const setState = (next) => {
      if (state === next) return;
      state = next;
      if (next === 'off') delete el.dataset.panText; else el.dataset.panText = next;
    };
    let leaveTimer = 0;
    const stopLeave = () => { window.clearTimeout(leaveTimer); leaveTimer = 0; };
    const stopTimer = () => { window.clearTimeout(timer); timer = 0; };
    const hoverFor = (event, onText) => resolvePanTextHover({
      toolIsPan: true,
      spaceHeld: spaceHeld || Boolean(press?.panning),
      pointerType: event.pointerType,
      buttons: event.buttons,
      overText: onText,
      state: state,
      selectionLive: hasLivePdfTextSelection(window.getSelection?.()),
    });
    const onMove = (event) => {
      const glyph = isPanTextTarget(event.target);
      lastPoint = { clientX: event.clientX, clientY: event.clientY };
      // A mark over the text owns the hover (owner 2026-10-22). The hit test
      // walks the page's marks, so a move asks only while the I-beam shows
      // (onto a mark it goes at once); the rest timer asks when it fires.
      const onMark = state === 'on'
        && markAt(event) === true;
      const onText = glyph && !onMark;
      // A gap between text boxes on a line: off text only once the pointer
      // stays off it for PAN_TEXT_LEAVE_GRACE_MS (Bugbot #832). Onto a mark
      // the I-beam goes at once, so a press there never selects text.
      if (!onMark && panTextLeaveWaits({
        toolIsPan: true,
        spaceHeld: spaceHeld || Boolean(press?.panning),
        pointerType: event.pointerType,
        buttons: event.buttons,
        overText: onText,
      }) && (overText || timer || state === 'on')) {
        if (!leaveTimer) {
          const { pointerType } = event;
          leaveTimer = window.setTimeout(() => {
            leaveTimer = 0;
            overText = false;
            const late = hoverFor({ pointerType, buttons: 0 }, false);
            if (late.stopTimer) stopTimer();
            setState(late.state);
          }, PAN_TEXT_LEAVE_GRACE_MS);
        }
        return;
      }
      stopLeave();
      overText = onText;
      const next = hoverFor(event, overText);
      if (next.stopTimer) stopTimer();
      setState(next.state);
      if (next.startTimer && !timer) {
        timer = window.setTimeout(() => {
          timer = 0;
          if (overText && !spaceHeld && !press
            && markAt(lastPoint) !== true) setState('on');
        }, PAN_TEXT_HOVER_MS);
      }
    };
    const onLeave = () => {
      overText = false;
      stopLeave();
      stopTimer();
      if (state === 'on') {
        setState(hasLivePdfTextSelection(window.getSelection?.()) ? 'keep' : 'off');
      }
    };
    // A click (no drag) on the page away from the text clears a Pan selection,
    // like a click on the page under Text Select.
    const onDown = (event) => {
      const onMark = markAt(event);
      if (onMark) { stopTimer(); stopLeave(); setState('off'); }
      const onText = isPanTextTarget(event.target) && !onMark;
      press = {
        panning: state !== 'on' || !onText,
        x: event.clientX,
        y: event.clientY,
        onText,
      };
    };
    const onUp = (event) => {
      const start = press;
      press = null;
      // Any live Pan selection, not only in 'keep': within the leave grace the
      // state can still read 'on' when the click lands off text (Bugbot #832).
      if (!start || start.onText || state === 'off') return;
      if (!hasLivePdfTextSelection(window.getSelection?.())) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > PAN_TEXT_CLICK_SLOP_PX) return;
      try { window.getSelection?.()?.removeAllRanges?.(); } catch { /* noop */ }
    };
    const onSelectionChange = () => {
      const live = hasLivePdfTextSelection(window.getSelection?.());
      setState(resolvePanTextSelectionChange({ state: state, selectionLive: live }));
    };
    // Scroll or zoom under a still pointer moves the text away from it, and
    // no pointermove says so: drop the I-beam until the next move re-checks
    // (Codex #832). Not mid-press: a text drag that autoscrolls keeps going.
    const onScroll = () => {
      if (press || state !== 'on') return;
      overText = false;
      stopLeave();
      stopTimer();
      setState(hasLivePdfTextSelection(window.getSelection?.()) ? 'keep' : 'off');
    };
    const onKey = event => {
      if(event.code !== 'Space') return;
      spaceHeld = event.type === 'keydown';
      if(spaceHeld) { stopTimer(); stopLeave(); setState('off'); }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT, onScroll);
    el.addEventListener('pointermove', onMove, { capture: true, passive: true });
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    el.addEventListener('pointerup', onUp, { capture: true, passive: true });
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      stopTimer();
      stopLeave();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT, onScroll);
      el.removeEventListener('pointermove', onMove, true);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
      setState('off');
    };
  }, [enabled, viewportRef]);
}
