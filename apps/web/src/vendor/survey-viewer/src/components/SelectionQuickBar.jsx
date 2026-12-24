// Walkthru stand-in for Survey's src/components/SelectionQuickBar.jsx
// (KAL-1000): the Signature card asks it where the page area is. Walkthru's
// own bar is selection-quick-bar.tsx. Walkthru's own file, never synced.
import { viewerBounds as pageArea } from '@/lib/keep-on-screen';

// The tool's options row lies over the top of the page: stay clear of it.
const optionsRow = () => [...document.querySelectorAll('[data-testid="viewer-tool-subrow-slot"]')]
  .find((slot) => slot.closest('[hidden], [inert]') === null);

export function viewerBounds() {
  const bounds = pageArea();
  const row = optionsRow()?.getBoundingClientRect();
  return row && row.height > 0 ? { ...bounds, top: Math.max(bounds.top, row.bottom) } : bounds;
}

export function watchViewerBounds(place) {
  place();
  window.addEventListener('resize', place);
  const slot = optionsRow();
  const observer = slot && typeof ResizeObserver === 'function' ? new ResizeObserver(() => place()) : null;
  if (slot) observer?.observe(slot);
  return () => {
    window.removeEventListener('resize', place);
    observer?.disconnect();
  };
}
