// Walkthru stand-in for Survey's src/mobile/PhoneSheet.jsx (KAL-1064): the same
// drawer (title, rows, the place a setting's own choices take), standing in
// Walkthru's phone sheet, which owns the card, its slide, swipe, Back and
// focus. Walkthru's own file, never synced.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PhoneSheet as WalkthruSheet } from '@/components/phone-sheet';
import { useMoreBelow } from '../hooks/useMoreBelow.js';
import { PhoneSheetSlot } from './phoneSheetSlot.js';
import { drawerRoom, slideAway } from './slideAway.js';
import { useDockPress } from './useDockPress.js';
import './phoneDrawers.css';

const stay = () => {};

export default function PhoneSheet({ open, onClose, title, label = title, className = '', headerEnd = null, locked = false, children, ...rest }) {
  const [slotEl, setSlotEl] = useState(null);
  const [taken, setTaken] = useState(false);
  const scrollRef = useRef(null);
  // Its rows stand a tick after it opens, with the slot.
  useMoreBelow(scrollRef, Boolean(slotEl));
  const slot = useMemo(() => ({ el: slotEl, take: setTaken }), [slotEl]);
  // While it slides away it shows what it held: its owner may have let go of that.
  const [held, setHeld] = useState(() => children);
  if (open && held !== children) setHeld(() => children);
  const shown = open ? children : held;
  // Its owner took it out of the page at once (Add note, Use): a copy slides down.
  const isOpen = useRef(open);
  useLayoutEffect(() => { isOpen.current = open; }, [open]);
  useLayoutEffect(() => {
    if (!slotEl) return undefined;
    const sheet = slotEl.closest('.phone-sheet');
    const backdrop = sheet?.previousElementSibling;
    return () => {
      const room = drawerRoom(sheet, backdrop);
      queueMicrotask(() => { if (isOpen.current && !sheet?.isConnected) slideAway(sheet, backdrop, room); });
    };
  }, [slotEl]);
  const leave = typeof locked === 'function' ? locked : locked ? stay : onClose;
  useDockPress(open, leave, locked);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <WalkthruSheet
      open={open}
      onClose={leave}
      label={label}
      card={`mobile-tool-sheet${taken ? ' is-picking' : ''}${className ? ` ${className}` : ''}`}
      cardProps={rest}
      locked={Boolean(locked)}
    >
      <header className="mobile-tool-sheet__header">
        <strong>{title}</strong>
        {headerEnd}
      </header>
      <PhoneSheetSlot.Provider value={slot}>
        <div ref={scrollRef} className="mobile-pdf-text-defaults__scroll">{typeof shown === 'function' ? shown(onClose) : shown}</div>
      </PhoneSheetSlot.Provider>
      <div ref={setSlotEl} className="mobile-tool-sheet__slot" />
    </WalkthruSheet>,
    document.body,
  );
}
