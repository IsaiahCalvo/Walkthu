// Vendored from Survey: src/utils/mobilePinchGesture.js at Survey commit 033270b (KAL-953).
// Copied as-is so Walkthru's viewer moves with Survey's own numbers. Do not edit here;
// copy the file from Survey again (see README.md).
export function resolvePinchCommitCursor(gesture) {
  return {
    x: Number.isFinite(gesture?.currentCursorX) ? gesture.currentCursorX : gesture?.originCursorX,
    y: Number.isFinite(gesture?.currentCursorY) ? gesture.currentCursorY : gesture?.originCursorY,
  };
}

export function resolvePinchEndTransition(mode, remainingTouchCount) {
  const remaining = Math.max(0, Number(remainingTouchCount) || 0);
  if (mode === 'pinch') {
    return { commit: true, nextMode: remaining > 0 ? 'pinch-release' : null };
  }
  if (mode === 'pinch-release') {
    return { commit: false, nextMode: remaining > 0 ? 'pinch-release' : null };
  }
  return { commit: false, nextMode: mode || null };
}
