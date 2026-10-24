// Behavioral tests copied from deployed Survey 4f3abfb7; imports target the owned snapshot.
// Pan over text (owner 2026-10-14: "when I was using Drawboard I was able to
// have the pan tool selected and still hover over text and select it").
// Drawboard measured (scratchpad panText/evidence/db-pantext*.json): the Pan
// tool shows the grab hand over text, then an I-beam once the mouse or pen has
// rested on it 200 ms; a drag that starts before the rest, or on blank page,
// pans; after it, the drag selects text; a finger always pans.
// Replaces the 2026-10-13 rule "Pan never selects text" (we misread the owner).
import test from 'node:test';


import assert from 'node:assert/strict';


import {
  PAN_TEXT_HOVER_MS,
  PAN_TEXT_LEAVE_GRACE_MS,
  deviceCanHover,
  hasLivePdfTextSelection,
  isHoverPointer,
  isPanTextTarget,
  isTextSelectionCaptureTool,
  markTakesPanTextHover,
  panTextLeaveWaits,
  panTextOwnsPress,
  resolvePanTextHover,
  resolvePanTextSelectionChange,
  shouldMountPanTextLayer,
} from '../apps/web/src/components/viewer/survey/utils/panTextSelect.js';



const base = { toolIsPan: true, spaceHeld: false, pointerType: 'mouse', buttons: 0, overText: true, state: 'off' };



test('the rest before Pan selects text is Drawboard\'s 200 ms', () => {
  assert.equal(PAN_TEXT_HOVER_MS, 200);
});



test('a mouse or pen resting on text starts the timer; the timer (not the move) turns the I-beam on', () => {
  assert.deepEqual(resolvePanTextHover(base), { state: 'off', startTimer: true, stopTimer: false });
  assert.deepEqual(resolvePanTextHover({ ...base, pointerType: 'pen' }).startTimer, true);
  // Already on: stays on, nothing to restart.
  assert.deepEqual(resolvePanTextHover({ ...base, state: 'on' }), { state: 'on', startTimer: false, stopTimer: false });
});



test('leaving the text goes back to the grab hand (or keeps a live selection selectable)', () => {
  assert.equal(resolvePanTextHover({ ...base, overText: false, state: 'on' }).state, 'off');
  assert.equal(resolvePanTextHover({ ...base, overText: false, state: 'on', selectionLive: true }).state, 'keep');
  assert.equal(resolvePanTextHover({ ...base, overText: false, state: 'off' }).stopTimer, true);
});



test('a finger never hovers into text; Space held is a pure pan; other tools never', () => {
  assert.equal(isHoverPointer('touch'), false);
  assert.deepEqual(resolvePanTextHover({ ...base, pointerType: 'touch' }), { state: 'off', startTimer: false, stopTimer: true });
  assert.equal(resolvePanTextHover({ ...base, spaceHeld: true }).startTimer, false);
  assert.equal(resolvePanTextHover({ ...base, spaceHeld: true, state: 'on' }).state, 'off');
  assert.equal(resolvePanTextHover({ ...base, toolIsPan: false }).startTimer, false);
});



test('mid-drag nothing changes (a text drag keeps its I-beam, a pan keeps panning)', () => {
  assert.deepEqual(resolvePanTextHover({ ...base, buttons: 1, state: 'on', overText: false }), { state: 'on', startTimer: false, stopTimer: false });
  assert.deepEqual(resolvePanTextHover({ ...base, buttons: 1, state: 'off' }), { state: 'off', startTimer: false, stopTimer: false });
});



test('only a left mouse / pen press on the text layer with the I-beam showing selects text', () => {
  const press = { toolIsPan: true, spaceHeld: false, state: 'on', pointerType: 'mouse', button: 0, onTextLayer: true };
  assert.equal(panTextOwnsPress(press), true);
  assert.equal(panTextOwnsPress({ ...press, pointerType: 'pen' }), true);
  assert.equal(panTextOwnsPress({ ...press, state: 'off' }), false, 'before the rest a press pans');
  assert.equal(panTextOwnsPress({ ...press, state: 'keep' }), false, 'off the text a press pans');
  assert.equal(panTextOwnsPress({ ...press, onTextLayer: false }), false, 'blank page pans');
  assert.equal(panTextOwnsPress({ ...press, pointerType: 'touch' }), false, 'a finger pans');
  assert.equal(panTextOwnsPress({ ...press, button: 1 }), false, 'middle button pans');
  assert.equal(panTextOwnsPress({ ...press, spaceHeld: true }), false, 'Space pans');
  assert.equal(panTextOwnsPress({ ...press, toolIsPan: false }), false);
});



test('a kept selection ends when the selection is gone', () => {
  assert.equal(resolvePanTextSelectionChange({ state: 'keep', selectionLive: false }), 'off');
  assert.equal(resolvePanTextSelectionChange({ state: 'keep', selectionLive: true }), 'keep');
  assert.equal(resolvePanTextSelectionChange({ state: 'on', selectionLive: false }), 'on');
});



test('the text layer is mounted under Pan only where a pointer can hover (not on a phone)', () => {
  assert.equal(shouldMountPanTextLayer({ toolIsPan: true, canHover: true }), true);
  assert.equal(shouldMountPanTextLayer({ toolIsPan: true, canHover: false }), false);
  assert.equal(shouldMountPanTextLayer({ toolIsPan: false, canHover: true }), false);
  assert.equal(deviceCanHover(null), false);
  assert.equal(deviceCanHover({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(deviceCanHover({ matchMedia: () => { throw new Error('x'); } }), false);
});



test('Pan and Text Select feed the text quick menu; other tools do not', () => {
  assert.equal(isTextSelectionCaptureTool('pan'), true);
  assert.equal(isTextSelectionCaptureTool('text-select'), true);
  for (const tool of ['select', 'pen', 'rect', 'eraser', 'text-highlight']) assert.equal(isTextSelectionCaptureTool(tool), false, tool);
});



test('text targets: glyph boxes only (not image stand-ins, not elsewhere)', () => {
  const el = (span) => ({ closest: () => span });
  const span = { getAttribute: () => null, classList: { contains: () => false } };
  assert.equal(isPanTextTarget(el(span)), true);
  assert.equal(isPanTextTarget({ nodeType: 3, parentElement: el(span) }), true);
  assert.equal(isPanTextTarget(el({ getAttribute: (n) => (n === 'role' ? 'img' : null), classList: { contains: () => false } })), false);
  assert.equal(isPanTextTarget(el(null)), false);
  assert.equal(isPanTextTarget(null), false);
  const inLayer = { nodeType: 3, parentElement: { closest: (s) => (s === '.pdfjsTextLayer' ? {} : null) } };
  assert.equal(hasLivePdfTextSelection({ isCollapsed: false, rangeCount: 1, anchorNode: inLayer }), true);
  assert.equal(hasLivePdfTextSelection({ isCollapsed: true, rangeCount: 1, anchorNode: inLayer }), false);
  assert.equal(hasLivePdfTextSelection({ isCollapsed: false, rangeCount: 1, anchorNode: { nodeType: 1, closest: () => null } }), false);
  assert.equal(hasLivePdfTextSelection(null), false);
});



// Owner 2026-10-22: "when I hover over an annotation but that annotation is
// also over text, the cursor turns into a text cursor which is wrong ... It
// should only show the text cursor if there's no annotation already over it."
test('a mark over text takes the hover from it; a text markup keeps the I-beam', () => {
  const ink = { data: { type: 'ink' } };
  const highlight = { data: { type: 'text-markup', markupType: 'highlight', selectionGroupId: 'g1' } };
  assert.equal(markTakesPanTextHover(null), false, 'no hit: the text keeps the I-beam');
  assert.equal(markTakesPanTextHover({ kind: 'page', pageNumber: 1 }), false, 'bare page');
  assert.equal(markTakesPanTextHover({ kind: 'annotation', pageNumber: 1, annotationIndex: 0 }, ink), true);
  assert.equal(markTakesPanTextHover({ kind: 'annotation', pageNumber: 1, annotationIndex: 0 }), true, 'unknown mark still covers the text');
  assert.equal(markTakesPanTextHover({ kind: 'annotation', pageNumber: 1, annotationIndex: 2 }, highlight), false, 'a highlight lies on its own text');
  assert.equal(markTakesPanTextHover({ kind: 'callout', pageNumber: 1, calloutId: 'c' }), true);
  assert.equal(markTakesPanTextHover({ kind: 'counter', pageNumber: 1 }), true);
  assert.equal(markTakesPanTextHover({ kind: 'group', pageNumber: 1, groupIndices: [0, 1] }), true);
});
