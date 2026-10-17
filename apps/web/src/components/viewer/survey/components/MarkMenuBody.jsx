// Menu body copied from Survey; icons use the shared Survey renderer.
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {SurveyIcon as Icon} from '../SurveyIcon';
import {QUICK_ACTION_ICONS,moveMenuFocus,submenuSide} from '../utils/contextMenuLayout';
import {DESKTOP_RIGHT_RAIL_WIDTH} from '../utils/floatingUiGeometry';
const MENU_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'];
const useTooltip = () => label => ({title:label});
export default function MarkMenuBody({ layout, touchRows }) {
  const tip = useTooltip();
  const rootRef = useRef(null);
  const arrangeRowRef = useRef(null);
  const submenuRef = useRef(null);
  const focusSubmenuOnOpenRef = useRef(false);
  const [arrangeOpen, setArrangeOpen] = useState(false);
  // Hover opens / closes Arrange for a real mouse only. A finger's tap also
  // sends compatibility mouse events (and the browser re-sends them when the
  // submenu appears), which shut the submenu the tap had just opened.
  const onMouseHover = (open) => (event) => {
    if (event.pointerType === 'mouse') setArrangeOpen(open);
  };
  const arrange = layout.rows.find((row) => row.submenu) || null;

  const focusEl = (el) => { try { el?.focus({ preventScroll: true }); } catch { /* detached */ } };

  // Place the open submenu beside the Arrange row: to the right, or to the
  // left when the right side (less the desktop right rail) has no room; kept
  // above the bottom of the window.
  useLayoutEffect(() => {
    if (!arrangeOpen) return;
    const sub = submenuRef.current;
    const row = arrangeRowRef.current;
    const panel = rootRef.current?.closest('[data-annotation-context-menu]');
    if (!sub || !row || !panel) return;
    const pr = panel.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const sr = sub.getBoundingClientRect();
    const side = submenuSide({
      menuLeft: pr.left,
      menuRight: pr.right,
      submenuWidth: sr.width,
      boundLeft: 8,
      boundRight: window.innerWidth - (touchRows ? 8 : DESKTOP_RIGHT_RAIL_WIDTH + 8),
    });
    sub.dataset.side = side;
    sub.style.left = side === 'right' ? 'calc(100% + 2px)' : 'auto';
    sub.style.right = side === 'left' ? 'calc(100% + 2px)' : 'auto';
    // Line the first submenu row up with the Arrange row (1px border + 4px pad).
    const wantTop = rr.top - pr.top - 5;
    const maxTop = window.innerHeight - 8 - sr.height - pr.top;
    sub.style.top = `${Math.max(-pr.top + 8, Math.min(wantTop, maxTop))}px`;
    if (focusSubmenuOnOpenRef.current) {
      focusSubmenuOnOpenRef.current = false;
      focusEl(sub.querySelector('[data-submenu-key]:not([aria-disabled="true"])'));
    }
  }, [arrangeOpen, touchRows]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!MENU_KEYS.includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      const root = rootRef.current;
      if (!root) return;
      const active = document.activeElement;
      const inMenu = Boolean(active && root.contains(active));
      const handled = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      if (event.key === 'Enter') {
        if (!inMenu) return;
        handled();
        if (active.getAttribute('aria-disabled') === 'true') return;
        if (active.getAttribute('data-menu-key') === 'arrange') {
          // Enter on Arrange opens it with its first item focused.
          if (arrangeOpen) focusEl(submenuRef.current?.querySelector('[data-submenu-key]:not([aria-disabled="true"])'));
          else { focusSubmenuOnOpenRef.current = true; setArrangeOpen(true); }
          return;
        }
        active.click();
        return;
      }
      handled();
      const subKey = inMenu ? active.getAttribute('data-submenu-key') : null;
      if (subKey) {
        const subItems = [...(submenuRef.current?.querySelectorAll('[data-submenu-key]:not([aria-disabled="true"])') || [])];
        const at = subItems.indexOf(active);
        if (event.key === 'ArrowLeft') {
          setArrangeOpen(false);
          focusEl(arrangeRowRef.current);
        } else if (subItems.length > 0) {
          const n = subItems.length;
          const next = event.key === 'ArrowDown' ? (at + 1) % n
            : event.key === 'ArrowUp' ? (at - 1 + n) % n
            : event.key === 'Home' ? 0
            : event.key === 'End' ? n - 1
            : at;
          focusEl(subItems[next]);
        }
        return;
      }
      const activeKey = inMenu ? active.getAttribute('data-menu-key') : null;
      if (event.key === 'ArrowRight' && activeKey === 'arrange') {
        if (arrange?.disabled) return;
        if (arrangeOpen) {
          focusEl(submenuRef.current?.querySelector('[data-submenu-key]:not([aria-disabled="true"])'));
        } else {
          focusSubmenuOnOpenRef.current = true;
          setArrangeOpen(true);
        }
        return;
      }
      const stops = [
        layout.quick.filter((it) => !it.disabled).map((it) => it.key),
        ...layout.rows.filter((it) => !it.disabled).map((it) => [it.key]),
      ];
      let current = null;
      if (activeKey) {
        const row = stops.findIndex((keys) => keys.includes(activeKey));
        if (row >= 0) current = { row, col: stops[row].indexOf(activeKey) };
      }
      const next = moveMenuFocus(stops, current, event.key);
      if (!next) return;
      const rows = stops.filter((keys) => keys.length > 0);
      const key = rows[next.row]?.[next.col];
      if (key !== 'arrange') setArrangeOpen(false);
      focusEl(root.querySelector(`[data-menu-key="${key}"]`));
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [layout, arrange, arrangeOpen]);

  // The hint sits above the icon row, clear of the rows below it.
  const tipFor = (label) => (touchRows ? {} : tip(label, 'above'));
  return (
    <div ref={rootRef} className="annotation-menu-body">
      <div role="group" aria-label="Edit" className="annotation-menu-quick">
        {layout.quick.map((it) => {
          const hint = tipFor(it.label);
          return (
          <button
            key={it.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-menu-key={it.key}
            aria-label={it.label}
            aria-disabled={it.disabled ? 'true' : undefined}
            className={`annotation-menu-icon${it.key === 'delete' ? ' annotation-menu-icon--danger' : ''}`}
            onClick={it.disabled ? undefined : it.onClick}
            {...hint}
            onPointerEnter={(e) => { onMouseHover(false)(e); hint.onPointerEnter?.(e); }}
          >
            <Icon name={QUICK_ACTION_ICONS[it.key]} size={16} color="currentColor" />
          </button>
          );
        })}
      </div>
      {layout.rows.length > 0 && <div role="separator" className="annotation-menu-separator" />}
      {layout.rows.map((it) => (it.submenu ? (
        <div key={it.key} className="annotation-menu-subhost">
          <div
            ref={arrangeRowRef}
            role="menuitem"
            tabIndex={-1}
            data-menu-key={it.key}
            aria-haspopup="menu"
            aria-expanded={arrangeOpen ? 'true' : 'false'}
            aria-disabled={it.disabled ? 'true' : undefined}
            className={`annotation-menu-row${arrangeOpen ? ' is-open' : ''}`}
            // A mouse opens it on hover; a finger or pen taps it.
            onPointerEnter={it.disabled ? undefined : onMouseHover(true)}
            onClick={it.disabled ? undefined : () => setArrangeOpen((open) => (touchRows ? !open : true))}
          >
            <span>{it.label}</span>
            <span className="annotation-menu-chevron" aria-hidden="true">
              <Icon name="chevronRight" size={14} color="currentColor" />
            </span>
          </div>
          {arrangeOpen && (
            <div ref={submenuRef} role="menu" aria-label={it.label} className="annotation-menu-submenu">
              {it.submenu.map((sub) => (
                <div
                  key={sub.key}
                  role="menuitem"
                  tabIndex={-1}
                  data-submenu-key={sub.key}
                  aria-disabled={sub.disabled ? 'true' : undefined}
                  className="annotation-menu-row"
                  onClick={sub.disabled ? undefined : sub.onClick}
                >
                  {sub.label}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          key={it.key}
          role="menuitem"
          tabIndex={-1}
          data-menu-key={it.key}
          aria-disabled={it.disabled ? 'true' : undefined}
          className="annotation-menu-row"
          onPointerEnter={onMouseHover(false)}
          onClick={it.disabled ? undefined : it.onClick}
        >
          {it.label}
        </div>
      )))}
    </div>
  );
}
