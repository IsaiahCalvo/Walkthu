// KAL-393: the caret beside the top bar's Export button. The download button
// itself still exports the annotated PDF in one click; this caret opens the
// list of every export, so new formats (XFDF now, a review bundle later) have
// one place to live without crowding the bar.

import { useCallback, useEffect, useRef, useState } from 'react';
import AnchoredPopover from './AnchoredPopover';
import {SurveyIcon as Icon} from '../SurveyIcon';
import {useToolbarPopover} from '../use-toolbar-popover';
import { useTooltip } from '../tabs/Tooltip';
import './AnnotationDropdown.css';

export default function ExportMenu({ items = [], tooltip = {}, glyphSize = 10 }) {
  const tip = useTooltip();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const getAnchor = useCallback(() => buttonRef.current, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (buttonRef.current?.contains(event.target)) return;
      if (menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    menuRef.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  useToolbarPopover(open,()=>{setOpen(false);buttonRef.current?.focus();},buttonRef,menuRef);

  const visibleItems = items.filter((item) => typeof item?.onSelect === 'function');
  if (!visibleItems.length) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="chrome-control"
        aria-label="More export options"
        aria-haspopup="menu"
        aria-expanded={open}
        data-export-menu-trigger="true"
        onClick={() => setOpen((value) => !value)}
        {...tooltip}
        style={{ border: 'none', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer', width: 'auto', minWidth: 16, padding: '0 2px' }}
      >
        <Icon name="chevronDown" size={glyphSize} />
      </button>
      {open && (
        <AnchoredPopover getAnchor={getAnchor} gap={6}>
          <div
            ref={menuRef}
            role="menu"
            aria-label="Export"
            data-export-menu="true" data-rich-toolbar="true"
            className="survey-controls annotation-dropdown__popover"
            style={{ position: 'absolute', top: '100%', left: '50%', marginTop: 6, transform: 'translate(-50%, 0)' }}
          >
            {visibleItems.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className="annotation-dropdown__option"
                {...tip(item.title, 'below')}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </AnchoredPopover>
      )}
    </>
  );
}
