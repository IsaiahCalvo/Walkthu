// Walkthru stand-in for Survey's src/components/SelectionQuickBar.jsx
// (KAL-1000): the Signature card asks it where the page area is. Walkthru's
// own bar is selection-quick-bar.tsx. Walkthru's own file, never synced.
import { viewerBounds as pageArea } from '@/lib/keep-on-screen';
import { watchRightCardFrame as watchFrame } from '@/lib/right-card-frame';

// The tool's options row lies over the top of the page: stay clear of it.
const optionsRow = () => [...document.querySelectorAll('[data-testid="viewer-tool-subrow-slot"]')]
  .find((slot) => slot.closest('[hidden], [inert]') === null);

function viewerBounds() {
  const bounds = pageArea();
  const row = optionsRow()?.getBoundingClientRect();
  return row && row.height > 0 ? { ...bounds, top: Math.max(bounds.top, row.bottom) } : bounds;
}

export function watchRightCardFrame(phone, setFrame) {
  // `slide` is Survey's own way of gliding with a side panel; here the card is
  // glided by right-card-frame.ts, so it is always 0.
  return watchFrame((frame) => setFrame({ ...frame, slide: 0 }), { phone, bounds: viewerBounds, card: () => document.querySelector('[data-signature-card]') });
}
