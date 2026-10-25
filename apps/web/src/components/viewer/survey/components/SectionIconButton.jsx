/**
 * SectionIconButton.jsx — the ONE control for a section header action.
 *
 * Owner ruling 2026-10-02 (reversing 2026-10-01's quiet words): section header
 * actions such as "Select" and "+ Category" are ICONS, not words — "The icons
 * looked way better." Every list header that offers them puts them on the
 * label row, right-aligned, always in this order:
 *
 *   LABEL count ............................ [Select] [Add]
 *
 * The pair is fixed here so no screen invents its own glyph or size:
 *   select -> list-checks, add -> plus (from the editor proposal the owner
 *   picked the icons from). A header with a different action of the same
 *   kind (Edit, Export, Manage team) passes `icon`.
 *
 * The word lives in the accessible name and the tooltip ("Select",
 * "Add category", ...). A mode toggle (Select / Edit) passes `active` while
 * its mode is on: its name becomes "Done" (the caller passes that label) and
 * the glyph swaps to a check in the same calm ink - no gold (owner).
 *
 * `word` swaps the glyph for a short word on the same box, ink and states
 * ("All" / "None" in a select-mode row, 13px/500).
 *
 * Tooltip: the app's shared chip (TooltipContext) - the viewer's host inside
 * a document, the hub's own host on the home screen (KAL-65). Only a render
 * with no host at all (a unit test) falls back to the native title.
 */
import { useContext, useRef, useLayoutEffect, useImperativeHandle } from 'react';
import { attachLoadoutTransition } from '../utils/loadoutTransition';
import {SurveyIcon as Icon} from '../SurveyIcon';
import { TooltipContext } from '../tabs/Tooltip.jsx';
import './SectionIconButton.css';

export const SECTION_ACTION_ICONS = Object.freeze({
  select: 'listChecks',
  add: 'plus',
  // A list header's edit-mode toggle (owner 2026-10-02: not the Draw pencil).
  edit: 'editList',
  // The select-mode action row (SelectModeButtons below).
  duplicate: 'duplicate',
  move: 'moveTo',
  copy: 'copy',
  share: 'share',
  delete: 'trash',
});

/** A mode toggle that is on shows this "Done" glyph, in the same ink. */
export const SECTION_DONE_ICON = 'check';

export const SECTION_ICON_SIZES = Object.freeze({
  desktop: { hit: 28, glyph: 16 },
  phone: { hit: 44, glyph: 18 },
});

export default function SectionIconButton({
  action = 'add',
  triggerRef,
  icon,
  word,
  label,
  tooltip,
  active = false,
  phone = false,
  className = '',
  tooltipPlacement = 'below',
  // A Select / Edit toggle over an empty list (owner 2026-10-06): off, with
  // the reason as its tooltip. Never applies while the mode is on, so Done
  // always works.
  nothingToSelect = false,
  ...rest
}) {
  const bindTooltip = useContext(TooltipContext);
  const buttonRef = useRef(null);
  useImperativeHandle(triggerRef,()=>buttonRef.current);
  useLayoutEffect(() => {
    if (action !== 'select' && action !== 'edit') return undefined;
    const parent = buttonRef.current?.parentElement;
    if (!parent || parent.classList.contains('section-icon-actions__loadout')) return undefined;
    const layer = document.createElement('span');
    layer.className = 'section-icon-actions__ghosts';
    layer.setAttribute('data-loadout-ignore', '');
    layer.setAttribute('aria-hidden', 'true');
    const oldPosition = parent.style.position;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    parent.appendChild(layer);
    const detach = attachLoadoutTransition(parent, layer);
    return () => { detach?.(); layer.remove(); parent.style.position = oldPosition; };
  }, [action]);
  const empty = Boolean(nothingToSelect) && !active;
  const tip = empty
    ? (typeof nothingToSelect === 'string' ? nothingToSelect : 'Nothing to select')
    : (tooltip || label);
  const tipProps = bindTooltip ? bindTooltip(tip, tooltipPlacement) : { title: tip };
  const size = phone ? SECTION_ICON_SIZES.phone : SECTION_ICON_SIZES.desktop;
  return (
    <button
      ref={buttonRef}
      type="button"
      data-glyph-only=""
      data-section-action={action}
      data-morph-icon={word ? undefined : (active ? SECTION_DONE_ICON : (icon || SECTION_ACTION_ICONS[action]))}
      aria-label={label}
      className={`section-icon-btn${word ? ' is-word' : ''}${phone ? ' is-phone' : ''}${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      {...tipProps}
      {...rest}
      {...(empty ? { disabled: true, onClick: undefined } : null)}
    >
      {word
        ? <span className="section-icon-btn__word">{word}</span>
        : <Icon name={active ? SECTION_DONE_ICON : (icon || SECTION_ACTION_ICONS[action] || 'plus')} size={size.glyph} color="currentColor" />}
    </button>
  );
}

