// Survey's swipe rules, pinned by Survey's own tests (tests/swipeActionsRow.test.mjs,
// the pure part), so Walkthru's copy can never drift from Survey's numbers.
import assert from "node:assert/strict";
import { it } from "vitest";
import {
  SWIPE_ACTION_ORDER,
  SWIPE_ACTION_WIDTH,
  SWIPE_FLING_VELOCITY,
  SWIPE_SPRING,
  buildSwipeActions,
  canFullSwipe,
  fullSwipeThreshold,
  layerFrame,
  releaseVelocity,
  settleSwipe,
  splitSwipeSides,
  springAt,
  swipeOffset,
} from "./swipeActions";

const noop = () => {};

it('actions come in the select-mode order, Delete last, from the same handler names', () => {
  assert.deepEqual(SWIPE_ACTION_ORDER.map((a) => a.key), ['duplicate', 'move', 'copy', 'share', 'delete']);
  const all = buildSwipeActions({ onDelete: noop, onShare: noop, onCopy: noop, onMove: noop, onDuplicate: noop });
  assert.deepEqual(all.map((a) => a.key), ['duplicate', 'move', 'copy', 'share', 'delete']);
  assert.equal(all.at(-1)?.danger, true);
  assert.equal(all.filter((a) => a.danger).length, 1);
});

it('a missing handler or can:false leaves an action out; a reason string keeps it, explaining', () => {
  const list = buildSwipeActions({ onDuplicate: noop, onShare: noop, onDelete: noop, can: { duplicate: false, share: 'Only the owner can share' } });
  assert.deepEqual(list.map((a) => a.key), ['share', 'delete']);
  assert.equal(list[0].reason, 'Only the owner can share');
  assert.equal(list[1].reason, null);
  assert.equal(buildSwipeActions({ onDelete: noop, labels: { delete: 'Remove' } })[0].label, 'Remove');
  assert.deepEqual(buildSwipeActions({}), []);
});

it('like the HTML: one action per side - Delete on the right, one everyday action on the left', () => {
  const five = buildSwipeActions({ onDelete: noop, onShare: noop, onCopy: noop, onMove: noop, onDuplicate: noop });
  const sides = splitSwipeSides(five);
  assert.deepEqual(sides.trailing.map((a) => a.key), ['delete']);
  assert.deepEqual(sides.leading.map((a) => a.key), ['duplicate'], 'Duplicate first when the list does not say');
  const shared = splitSwipeSides(buildSwipeActions({ lead: 'share', onDelete: noop, onShare: noop, onDuplicate: noop }));
  assert.deepEqual(shared.leading.map((a) => a.key), ['share']);
  assert.deepEqual(splitSwipeSides(buildSwipeActions({ onMove: noop, onDelete: noop })).leading.map((a) => a.key), ['move']);
  assert.deepEqual(splitSwipeSides(buildSwipeActions({ onMove: noop, onCopy: noop, onDelete: noop, can: { move: 'Needs another module' } })).leading.map((a) => a.key), ['copy'], 'a blocked action is skipped on the left');
  const onlyDelete = splitSwipeSides(buildSwipeActions({ onDelete: noop }));
  assert.deepEqual(onlyDelete.leading, []);
  assert.equal(canFullSwipe(onlyDelete.trailing), true);
  assert.equal(canFullSwipe(splitSwipeSides(buildSwipeActions({ onDelete: noop, can: { delete: 'Only the owner can delete' } })).trailing), false, 'a blocked Delete is never full-swiped');
  assert.equal(SWIPE_ACTION_WIDTH, 76, "the HTML's action width");
});

it('the row follows the finger to the whole row, rubber-bands past it, and never opens an empty side', () => {
  const sides = splitSwipeSides(buildSwipeActions({ onDelete: noop }));
  assert.equal(swipeOffset(-100, { ...sides, rowWidth: 360 }), -100);
  assert.equal(swipeOffset(-300, { ...sides, rowWidth: 360 }), -300, '1:1 when it can be full-swiped');
  const past = swipeOffset(-500, { ...sides, rowWidth: 360 });
  assert.ok(past < -360 && past > -500, 'gives less past the row');
  assert.equal(swipeOffset(80, { ...sides, rowWidth: 360 }), 0, 'nothing on the left: it does not move');
  const blocked = splitSwipeSides(buildSwipeActions({ onDelete: noop, can: { delete: 'No' } }));
  assert.ok(Math.abs(swipeOffset(-200, { ...blocked, rowWidth: 360 })) < 200, 'a blocked side stops at its block');
});

it('let go: half the block opens, a flick decides, a full swipe runs it', () => {
  const rowWidth = 360;
  const base = { count: 1, rowWidth, full: true, armed: false };
  assert.equal(fullSwipeThreshold(1, rowWidth), Math.max(76 + 48, rowWidth * 0.56));
  assert.equal(settleSwipe({ ...base, offset: -40, velocity: 0 }), 'open');
  assert.equal(settleSwipe({ ...base, offset: -30, velocity: 0 }), 'close');
  assert.equal(settleSwipe({ ...base, offset: 30, velocity: 0 }), 'close', 'the left side works the same way');
  assert.equal(settleSwipe({ ...base, offset: 40, velocity: 0 }), 'open');
  assert.equal(settleSwipe({ ...base, offset: -20, velocity: -1200 }), 'open', 'a flick left opens');
  assert.equal(settleSwipe({ ...base, offset: -60, velocity: 1200 }), 'close', 'a flick right shuts');
  assert.equal(settleSwipe({ ...base, offset: -250, velocity: 0, armed: true }), 'full');
  assert.equal(settleSwipe({ ...base, offset: -250, velocity: SWIPE_FLING_VELOCITY + 100, armed: true }), 'open', 'flicked back');
  assert.equal(settleSwipe({ ...base, offset: -120, velocity: -2500 }), 'full', 'a hard flick past the block');
  assert.equal(settleSwipe({ ...base, offset: -250, velocity: 0, full: false, armed: true }), 'open', 'blocked: no full swipe');
  assert.equal(releaseVelocity([[0, 100], [50, 50], [100, 0]]), -1000);
});

it("the block rides the row's edge, its glyph centred in the strip, icon then label", () => {
  const shut = layerFrame({ x: 0, side: 'trailing' });
  assert.equal(shut.layerX, -0);
  assert.equal(shut.iconOpacity, 0);
  const open = layerFrame({ x: -76, side: 'trailing' });
  assert.equal(open.layerX, -76, 'fills exactly the strip it uncovers');
  assert.equal(open.anchorX, 38, 'glyph in the middle of it');
  assert.equal(open.iconOpacity, 1);
  assert.equal(open.labelOpacity, 1);
  const peek = layerFrame({ x: -30, side: 'trailing' });
  assert.ok(peek.iconOpacity > 0 && peek.iconOpacity < 1 && peek.labelOpacity === 0, 'the icon comes first');
  const covered = layerFrame({ x: -250, side: 'trailing', coverRank: 0, cover: 1 });
  assert.equal(covered.anchorX, 38, 'armed: the glyph stays by the row edge');
  const lead = layerFrame({ x: 76, side: 'leading' });
  assert.equal(lead.layerX, 76);
  assert.equal(lead.anchorX, -38);
});

it("no-bounce springs: the HTML's 0.26s / 0.4s, eased, never past the target", () => {
  assert.deepEqual(SWIPE_SPRING, { snappy: 0.26, smooth: 0.4, morph: 0.42 });
  let max = -Infinity;
  for (let t = 0; t <= 1; t += 0.01) max = Math.max(max, springAt({ from: 0, to: -76, duration: SWIPE_SPRING.snappy, t }).value);
  assert.ok(max <= 0, 'no overshoot');
  assert.ok(Math.abs(springAt({ from: 0, to: -76, duration: SWIPE_SPRING.snappy, t: 0.3 }).value + 76) < 2, 'settled by ~0.3s');
});
