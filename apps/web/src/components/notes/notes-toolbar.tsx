"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ToolButtonTooltip } from "../tool-button-tooltip";
import type { NotesCommand, NotesCommandArgs, NotesEngineState, NotesMode, NotesStyle, NotesSubTool, NotesTool } from "@walkthrough/notes-engine";
import { NotesIcon, type NotesIconName } from "./notes-icons";
import { NotesColorPicker } from "./notes-color-picker";
import { NOTES_ALIGNMENTS, NOTES_COLORS, NOTES_ERASER_SIZES, NOTES_MARKS, NOTES_PRIMARY_TOOLS, NOTES_TABLE_COMMANDS, NOTES_WIDTHS, notesColumnWidths, notesListChoices, notesListPressed, notesMarkPressed, notesSizeChoices, notesStyleAvailable, notesToolChoices } from "./notes-toolbar-model";
import styles from "./notes-toolbar.module.css";

export interface NotesToolbarProps {
  state: NotesEngineState;
  onTool: (tool: NotesTool, subTool?: NotesSubTool) => void;
  onStyle: (patch: Partial<NotesStyle>) => void;
  onCommand: (command: NotesCommand, args?: NotesCommandArgs) => void;
  className?: string;
}

export interface NotesToolbarControlsProps {
  state: NotesEngineState;
  onModeChange?: (mode: NotesMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoom: (zoom: number) => void;
  onFit: () => void;
  onHome?: () => void;
  showMode?: boolean;
  showZoom?: boolean;
  compactZoom?: boolean;
  className?: string;
}

function preserveMouseSelection(event: PointerEvent<HTMLElement>) {
  if (event.pointerType === "mouse" && event.button === 0) event.preventDefault();
}

function moveToolbarFocus(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0 || !buttons.length) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next]?.focus({ preventScroll: true });
}

function IconButton({ label, icon, pressed, disabled, onClick, children, className, motionKey, preserveSelection = false }: {
  label: string; icon: NotesIconName; pressed?: boolean; disabled?: boolean; onClick: () => void;
  children?: ReactNode; className?: string; motionKey?: string; preserveSelection?: boolean;
}) {
  return <ToolButtonTooltip label={label} asChild boundarySelector="[data-notes-selection-layer], [data-notes-document]"><button type="button" className={`${styles.button} ${className ?? ""}`} aria-label={label}
    aria-pressed={pressed} disabled={disabled} onPointerDown={event => {
      if (preserveSelection && event.button === 0) event.preventDefault();
      else preserveMouseSelection(event);
    }} onClick={onClick}>
    <span className={styles.glyph} data-motion-key={motionKey}><NotesIcon name={icon} /></span>{children}
  </button></ToolButtonTooltip>;
}

function Divider() {
  return <span className={styles.divider} aria-hidden="true" />;
}

function focusPopupOption(popup: HTMLElement | null, button: HTMLButtonElement | null | undefined) {
  button?.focus({ preventScroll: true });
  if (!popup || !button || popup.clientHeight <= 0) return;
  const bounds = popup.getBoundingClientRect(), option = button.getBoundingClientRect();
  const top = bounds.top + popup.clientTop, bottom = top + popup.clientHeight;
  if (option.bottom > bottom) popup.scrollTop += option.bottom - bottom;
  else if (option.top < top) popup.scrollTop += option.top - top;
}

const sizeLabel = (value: number, unit: string) => `${Number(value.toFixed(2))} ${unit}`;

interface MenuOption {
  value: string;
  label: string;
  preview?: ReactNode;
  pressed?: boolean;
}

function editingHost(element: HTMLElement, editorRoot: HTMLElement) {
  let target = element;
  for (let parent = element.parentElement; parent && editorRoot.contains(parent); parent = parent.parentElement) {
    if (parent.getAttribute("contenteditable") === "false") break;
    if (parent.isContentEditable || parent.getAttribute("contenteditable") === "true") target = parent;
  }
  return target;
}

function popupBounds(origin: Element, boundary?: Element | null) {
  const viewport = window.visualViewport;
  const modalRect = (boundary ?? origin).closest("dialog[data-notes-expanded]")?.getBoundingClientRect();
  const modal = modalRect && modalRect.width > 0 && modalRect.height > 0 ? modalRect : null;
  const rail = (boundary ?? origin.closest("[data-notes-document]"))?.getBoundingClientRect();
  const railBounds = rail && rail.width > 0 && rail.height > 0 ? rail : null;
  const left = Math.max(viewport?.offsetLeft ?? 0, modal?.left ?? 0, railBounds?.left ?? 0);
  const top = Math.max(viewport?.offsetTop ?? 0, modal?.top ?? 0, railBounds?.top ?? 0);
  const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth), modal?.right ?? Infinity, railBounds?.right ?? Infinity);
  const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight), modal?.bottom ?? Infinity, railBounds?.bottom ?? Infinity);
  return { left, top, right, bottom };
}

function Dropdown({ label, value, options = [], onSelect, onOpen, children, className, header, footer, content, popupClassName, menu = false, disabled = false, selectionContext = false, boundary, placementKey }: {
  label: string; value?: string; options?: readonly MenuOption[]; onSelect?: (value: string) => void;
  onOpen?: () => void; children: ReactNode; className?: string; header?: ReactNode; footer?: ReactNode; content?: ReactNode; popupClassName?: string; menu?: boolean; disabled?: boolean; selectionContext?: boolean; boundary?: Element | null; placementKey?: object;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  const [selectionOwner, setSelectionOwner] = useState<string | undefined>(undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const keyboardOpen = useRef(false);
  const positionPopup = useRef<(() => void) | null>(null);
  const optionRole = menu ? "menuitem" : "option";
  const optionSelector = menu ? '[role^="menuitem"]' : '[role="option"]';
  const isDialog = Boolean(content);

  const close = (restoreFocus = keyboardOpen.current) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const openFrom = (trigger: HTMLButtonElement) => {
    setPortalRoot(selectionContext ? trigger.closest("[data-notes-selection-layer]") ?? document.body : trigger.closest("dialog[data-notes-expanded]") ?? document.body);
    setSelectionOwner(selectionContext ? trigger.closest("[data-notes-selection-owner]")?.getAttribute("data-notes-selection-owner") ?? undefined : undefined);
    onOpen?.();
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const trigger = triggerRef.current;
      const popup = popupRef.current;
      if (!trigger || !popup) return;
      const anchor = trigger.getBoundingClientRect();
      const layer = selectionContext ? trigger.closest("[data-notes-selection-layer]") : null;
      const destination = layer ?? trigger.closest("dialog[data-notes-expanded]") ?? document.body;
      setPortalRoot(current => current === destination ? current : destination);
      const origin = layer?.getBoundingClientRect();
      popup.style.position = layer ? "absolute" : "fixed";
      const { left, top, right, bottom } = popupBounds(trigger, boundary);
      const width = right - left;
      const height = bottom - top;
      popup.style.maxWidth = `${Math.max(0, width - 16)}px`;
      popup.style.minWidth = `${Math.min(126, Math.max(0, width - 16))}px`;
      const bounds = popup.getBoundingClientRect();
      const below = Math.max(0, top + height - anchor.bottom - 14);
      const above = Math.max(0, anchor.top - top - 14);
      const upward = bounds.height > below && above > below;
      popup.style.left = `${Math.max(left + 8, Math.min(left + width - bounds.width - 8, anchor.left)) - (origin?.left ?? 0)}px`;
      // A short canvas can fit a menu option but cannot fit it beside the accessory.
      const overlay = selectionContext && Math.max(above, below) < (window.matchMedia?.("(pointer: coarse)").matches ? 44 : 32) + 12;
      const maxHeight = Math.min(Math.max(0, height - 16), overlay ? height - 16 : upward ? above : below);
      const popupTop = overlay ? Math.max(top + 8, Math.min(bottom - Math.min(bounds.height, maxHeight) - 8, anchor.top))
        : upward ? Math.max(top + 8, anchor.top - Math.min(bounds.height, maxHeight) - 6) : Math.max(top + 8, Math.min(bottom - Math.min(bounds.height, maxHeight) - 8, anchor.bottom + 6));
      popup.style.top = `${popupTop - (origin?.top ?? 0)}px`;
      popup.style.maxHeight = `${maxHeight}px`;
      popup.style.visibility = "visible";
    };
    positionPopup.current = position;
    position();
    const dialog = triggerRef.current?.closest("dialog");
    const observer = dialog ? new MutationObserver(position) : null;
    if (dialog) observer?.observe(dialog, { attributes: true, attributeFilter: ["data-notes-expanded", "open"] });
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : null;
    const trigger = triggerRef.current;
    const editor = boundary ?? trigger?.closest("[data-notes-document]");
    if (trigger) resizeObserver?.observe(trigger);
    if (editor) resizeObserver?.observe(editor);
    const toolbar = trigger?.closest('[role="toolbar"]');
    if (toolbar) resizeObserver?.observe(toolbar);
    if (keyboardOpen.current) {
      const selected = isDialog ? popupRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]:not(:disabled)') : popupRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      focusPopupOption(popupRef.current, selected ?? popupRef.current?.querySelector<HTMLButtonElement>(optionSelector) ?? popupRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)"));
    }
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, { capture: true, passive: true });
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      positionPopup.current = null;
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [open, optionSelector, isDialog, portalRoot, boundary, selectionContext]);

  useLayoutEffect(() => { positionPopup.current?.(); }, [placementKey]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target as Node | null;
      if (!popupRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      if (keyboardOpen.current) triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab" && !isDialog) { setOpen(false); triggerRef.current?.focus({ preventScroll: true }); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || (event.target as HTMLElement).matches("input")) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(optionSelector)];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (!buttons.length) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    keyboardOpen.current = true;
    focusPopupOption(popupRef.current, buttons[next]);
  };

  return <>
    <ToolButtonTooltip label={label} asChild disabled={open} boundarySelector="[data-notes-selection-layer], [data-notes-document]"><button ref={triggerRef} type="button" className={`${styles.button} ${styles.dropdown} ${className ?? ""}`} aria-label={label}
      aria-haspopup={content ? "dialog" : menu ? "menu" : "listbox"} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled}
      onPointerDown={event => {
        if (selectionContext && event.button === 0) event.preventDefault();
        else preserveMouseSelection(event);
      }}
      onClick={event => { keyboardOpen.current = event.detail === 0; if (open) setOpen(false); else openFrom(event.currentTarget); }}
      onKeyDown={event => {
        if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault(); keyboardOpen.current = true; if (!open) openFrom(event.currentTarget);
      }}>
      {children}<NotesIcon name="chevron" className={styles.chevron} />
    </button></ToolButtonTooltip>
    {open && portalRoot ? createPortal(<div ref={popupRef} className={`${styles.popup} ${popupClassName ?? ""}`} data-notes-shortcut-scope
      data-notes-selection-owner={selectionOwner}
      onKeyDown={navigate} style={{ visibility: "hidden" }}>
      {header}
      {content ? <div id={id} role="dialog" aria-label={label}>{content}</div> : <div id={id} role={menu ? "menu" : "listbox"} aria-label={label} className={styles.options}>
        {options.map((option, index) => <button type="button" key={option.value} role={menu && option.pressed !== undefined ? "menuitemcheckbox" : optionRole}
          aria-selected={menu ? undefined : option.value === value} tabIndex={option.value === value || (!value && index === 0) ? 0 : -1}
          aria-checked={menu ? option.pressed : undefined}
          className={styles.option} onPointerDown={event => {
            if (selectionContext && event.button === 0) event.preventDefault();
            else preserveMouseSelection(event);
          }}
          onClick={() => {
            if (selectionContext) { close(); onSelect?.(option.value); }
            else { onSelect?.(option.value); close(); }
          }}>
          {option.preview ? <span className={styles.optionPreview} aria-hidden="true">{option.preview}</span> : null}<span>{option.label}</span>
        </button>)}
      </div>}{footer}
    </div>, portalRoot) : null}
  </>;
}

function WidthControl({ state, onStyle }: Pick<NotesToolbarProps, "state" | "onStyle">) {
  const eraser = state.subTool === "eraser";
  const value = eraser ? state.style.eraserSize : state.style.width;
  const label = eraser ? "Eraser size" : "Stroke width";
  const preview = (size: number) => <span className={eraser ? styles.eraserPreview : styles.strokePreview}
    style={{ "--stroke-width": `${Math.max(1, Math.min(6, size))}px` } as CSSProperties} />;
  return <Dropdown label={`${label}: ${value} pt`} value={String(value)} className={styles.widthControl}
    options={notesSizeChoices(value, eraser ? NOTES_ERASER_SIZES : NOTES_WIDTHS, eraser ? 128 : 64).map(size => ({ value: String(size), label: `${size} pt`, preview: preview(size) }))}
    onSelect={size => onStyle(eraser ? { eraserSize: Number(size) } : { width: Number(size) })}>
    {preview(value)}<span>{sizeLabel(value, "pt")}</span>
  </Dropdown>;
}

function TableWidthControl({ state, onCommand }: Pick<NotesToolbarProps, "state" | "onCommand">) {
  const width = state.tableColumnWidth;
  const values = notesColumnWidths(width);
  if (!state.capabilities.commands["table-column-width"] || !values.length) return null;
  return <Dropdown label={`Column width: ${width} px`} value={String(width)} className={`${styles.widthControl} ${styles.columnWidth}`}
    options={values.map(value => ({ value: String(value), label: `${value} px` }))}
    onSelect={value => onCommand("table-column-width", { width: Number(value) })}>
    <NotesIcon name="column" /><span>{sizeLabel(width!, "px")}</span>
  </Dropdown>;
}

function PaintControl({ state, onStyle, shape = false }: Pick<NotesToolbarProps, "state" | "onStyle"> & { shape?: boolean }) {
  const [paint, setPaint] = useState<"border" | "fill">("border");
  const hasFill = shape && notesStyleAvailable(state, "fillColor") && notesStyleAvailable(state, "fillOpacity") && ["rectangle", "ellipse", "polygon", "callout"].includes(state.subTool ?? "");
  const fill = hasFill && paint === "fill";
  const color = fill ? state.style.fillColor : state.style.color;
  const opacity = fill ? state.style.fillOpacity : state.style.opacity;
  return <Dropdown label={hasFill ? "Fill and border colors" : shape ? "Border color" : "Custom color"} value={color.toLowerCase()}
    className={`${styles.colorControl} ${styles.customColor}`} popupClassName={styles.colorPopup} onOpen={() => setPaint("border")}
    content={<NotesColorPicker color={color} opacity={opacity} showOpacity={notesStyleAvailable(state, fill ? "fillOpacity" : "opacity")}
      tabs={hasFill ? { active: paint, onSelect: setPaint } : undefined}
      matchFill={hasFill && !fill ? { color: state.style.fillColor, opacity: state.style.fillOpacity } : undefined}
      onChange={(hex, alpha) => onStyle(fill ? { fillColor: hex, fillOpacity: alpha } : notesStyleAvailable(state, "opacity") ? { color: hex, opacity: alpha } : { color: hex })} />}>
    {hasFill ? <span className={styles.combinedSwatch} aria-hidden="true" style={{ borderColor: state.style.color }}><span style={{ background: state.style.fillColor, opacity: state.style.fillOpacity }} /></span>
      : shape ? <span className={styles.swatch} aria-hidden="true" style={{ background: state.style.color }} />
        : <span className={styles.rainbow} aria-hidden="true"><span style={{ background: state.style.color }} /></span>}
  </Dropdown>;
}

function ShapeStyleControl({ state, onStyle }: Pick<NotesToolbarProps, "state" | "onStyle">) {
  return <Dropdown label={`Line style: ${state.style.lineStyle === "dash" ? "Dashed" : state.style.lineStyle === "dot" ? "Dotted" : "Solid"}`} value={state.style.lineStyle} className={styles.styleControl}
    options={[["solid", "Solid"], ["dash", "Dashed"]].map(([value, label]) => ({ value, label, preview: <span className={`${styles.lineSample} ${styles[value]}`} /> }))}
    onSelect={lineStyle => onStyle({ lineStyle: lineStyle as NotesStyle["lineStyle"] })}>
    <span className={`${styles.lineSample} ${styles[state.style.lineStyle]}`} aria-hidden="true" />
  </Dropdown>;
}

function ArrowheadPreview({ head }: { head: NotesStyle["arrowhead"] }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={head === "none" ? "M2 12h20" : "M2 12h17"} />
    {head === "solid" ? <path d="m14 7 8 5-8 5Z" fill="currentColor" /> : head === "open" ? <path d="m15 7 7 5-7 5" /> : null}
  </svg>;
}

function ArrowStyleControl({ state, onStyle, compact, callout = false }: Pick<NotesToolbarProps, "state" | "onStyle"> & { compact: boolean; callout?: boolean }) {
  const includeLine = compact && notesStyleAvailable(state, "lineStyle");
  return <Dropdown label={callout ? "Callout pointer style" : includeLine ? "Line and arrow styles" : `Arrowhead: ${state.style.arrowhead}`} value={state.style.arrowhead} className={styles.styleControl}
    options={[["none", "None"], ["solid", "Solid"], ["open", "Open"]].map(([value, label]) => ({ value, label, preview: <ArrowheadPreview head={value as NotesStyle["arrowhead"]} /> }))}
    onSelect={arrowhead => onStyle({ arrowhead: arrowhead as NotesStyle["arrowhead"] })}
    header={includeLine ? <div className={styles.menuLabel}>Arrowhead</div> : undefined}
    footer={<>
      {includeLine ? <div className={styles.arrowEnds} role="group" aria-label="Line style">{(["solid", "dash"] as const).map(lineStyle =>
        <button type="button" key={lineStyle} aria-label={lineStyle === "solid" ? "Solid line" : "Dashed line"} aria-pressed={state.style.lineStyle === lineStyle} onPointerDown={preserveMouseSelection} onClick={() => onStyle({ lineStyle })}>{lineStyle === "solid" ? "Solid line" : "Dashed line"}</button>)}</div> : null}
      {!callout && notesStyleAvailable(state, "arrowEnds") ? <div className={styles.arrowEnds} role="group" aria-label="Arrow ends">{(["end", "both", "none"] as const).map(ends =>
        <button type="button" key={ends} aria-pressed={state.style.arrowEnds === ends} onPointerDown={preserveMouseSelection} onClick={() => onStyle({ arrowEnds: ends })}>{ends === "end" ? "End" : ends === "both" ? "Both" : "None"}</button>)}</div> : null}
    </>}>
    <ArrowheadPreview head={state.style.arrowhead} />
  </Dropdown>;
}

function DrawSettings({ state, onStyle }: Pick<NotesToolbarProps, "state" | "onStyle">) {
  if (state.subTool === "eraser") return <>
    {notesStyleAvailable(state, "eraserMode") ? <div className={styles.eraserModes} role="group" aria-label="Eraser type">
      {state.capabilities.partialErase ? <IconButton label="Partial erase" icon="erase-partial" pressed={state.style.eraserMode === "partial"} onClick={() => onStyle({ eraserMode: "partial" })} /> : null}
      <IconButton label="Whole stroke erase" icon="erase-whole" pressed={state.style.eraserMode === "whole"} onClick={() => onStyle({ eraserMode: "whole" })} />
    </div> : null}{notesStyleAvailable(state, "eraserSize") ? <>{notesStyleAvailable(state, "eraserMode") ? <Divider /> : null}<WidthControl state={state} onStyle={onStyle} /></> : null}
  </>;
  return <>
    {notesStyleAvailable(state, "color") ? <div className={styles.quickColors} role="group" aria-label="Stroke color">
      {NOTES_COLORS.map(color => <ToolButtonTooltip key={color.value} label={color.label} asChild boundarySelector="[data-notes-selection-layer], [data-notes-document]"><button key={color.value} type="button" className={`${styles.button} ${styles.colorControl} ${styles.quickPreset}`} aria-label={color.label}
        aria-pressed={state.style.color.toLowerCase() === color.value} onPointerDown={preserveMouseSelection} onClick={() => onStyle({ color: color.value })}>
        <span className={styles.swatch} style={{ background: color.value }}>{state.style.color.toLowerCase() === color.value ? <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="m5 12 4 5L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}</span>
      </button></ToolButtonTooltip>)}<PaintControl state={state} onStyle={onStyle} />
    </div> : null}{notesStyleAvailable(state, "width") ? <>{notesStyleAvailable(state, "color") ? <Divider /> : null}<WidthControl state={state} onStyle={onStyle} /></> : null}
  </>;
}

export function NotesToolbar({ state, onTool, onStyle, onCommand, className }: NotesToolbarProps) {
  const [expandedTool, setExpandedTool] = useState<NotesTool | null>(null);
  const [compact, setCompact] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const secondaryRef = useRef<HTMLDivElement>(null);
  const previousPositions = useRef(new Map<string, DOMRect>());
  const animations = useRef<Animation[]>([]);
  const canEditText = state.capabilities.commands["edit-text"] === true;
  const selectedTool = state.contextTool ?? (state.selectionKind === "shape" ? "shapes" : state.selectionKind === "ink" ? "draw" : state.selectionKind === "table" ? "table" : canEditText ? "text" : null);
  // Flowing Text returns to native idle selection; Text box remains an armed placement tool.
  const idleTool = state.tool === "select" || state.tool === "pan" || state.tool === "text" && !["text-box", "callout"].includes(state.subTool ?? "");
  const selectedContext = idleTool || state.tool === selectedTool ? selectedTool : null;
  const contextTool = selectedContext ?? state.tool;
  const editText = selectedContext === "text" && canEditText && state.selectionKind !== "none";
  const contextState: NotesEngineState = selectedContext && !(state.tool === "text" && state.subTool === "callout") ? { ...state, tool: selectedContext, subTool: state.selectedSubTool ?? (selectedContext === "draw" ? "pen" : selectedContext === "shapes" ? "rectangle" : null) } : state;
  const parent = contextState.subTool;
  const callout = contextTool === "text" && parent === "callout";
  const choices = state.tool === contextTool || callout ? notesToolChoices(state, contextTool) : [];
  const expanded = expandedTool === contextTool;
  const insertOptions = [
    ...notesListChoices(state).filter(choice => choice.id !== "check" && choice.command && state.capabilities.commands[choice.command]).map(choice => ({ value: choice.command!, label: `${choice.label} list`, preview: <NotesIcon name={choice.icon} /> })),
    ...(state.capabilities.tools.table && state.capabilities.commands["table-insert"] ? [{ value: "table-insert", label: "Table", preview: <NotesIcon name="table" /> }] : []),
  ];
  const tableCommands = NOTES_TABLE_COMMANDS.filter(item => state.capabilities.commands[item.command] === true);
  const tableSettings = tableCommands.length > 0 || state.capabilities.commands["table-column-width"] === true && notesColumnWidths(state.tableColumnWidth).length > 0;
  const shapeSettings = (["color", "width", "lineStyle", ...(parent === "arrow" ? ["arrowhead"] : [])] as (keyof NotesStyle)[]).some(key => notesStyleAvailable(contextState, key));
  const drawSettings = (parent === "eraser" ? ["eraserMode", "eraserSize"] : ["color", "width"]).some(key => notesStyleAvailable(contextState, key as keyof NotesStyle));
  const calloutSettings = callout && (["color", "width", "lineStyle", "arrowhead"] as (keyof NotesStyle)[]).some(key => notesStyleAvailable(contextState, key));
  const hasSettings = contextTool === "table" ? state.selectionKind === "table" && tableSettings : (!expanded || selectedContext !== null) && Boolean(parent)
    && (contextTool === "draw" && drawSettings || contextTool === "shapes" && shapeSettings || calloutSettings);
  const secondaryVisible = !state.readOnly && (choices.length > 0 || hasSettings || editText || contextTool === "text" && state.tool === "text" && insertOptions.length > 0);
  const hasParents = choices.length > 0 || contextTool === "text" && state.tool === "text" && insertOptions.length > 0;
  const primaryTools = NOTES_PRIMARY_TOOLS.filter(tool => state.capabilities.tools[tool.id] === true);

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const measure = () => setCompact(toolbar.getBoundingClientRect().width <= 340);
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(entries => {
        const width = entries[0]?.contentRect.width;
        if (width !== undefined) setCompact(width <= 340);
      });
      observer.observe(toolbar);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const captureMotion = () => {
    previousPositions.current = new Map([...secondaryRef.current?.querySelectorAll<HTMLElement>("[data-motion-key]") ?? []]
      .map(element => [element.dataset.motionKey!, element.getBoundingClientRect()]));
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
  };

  useLayoutEffect(() => {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const glyphs = [...secondaryRef.current?.querySelectorAll<HTMLElement>("[data-motion-key]") ?? []];
    const beforePositions = new Map<string, { x: number; y: number }>();
    for (const element of glyphs) {
      const key = element.dataset.motionKey!;
      const previous = previousPositions.current.get(key);
      if (!previous) continue;
      const transform = getComputedStyle(element).transform;
      const values = transform.match(/^matrix(?:3d)?\(([^)]+)\)$/)?.[1].split(",").map(Number);
      const x = values?.[values.length === 16 ? 12 : 4] ?? 0;
      const y = values?.[values.length === 16 ? 13 : 5] ?? 0;
      beforePositions.set(key, { x: previous.x + x, y: previous.y + y });
    }
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
    const nextPositions = new Map<string, DOMRect>();
    for (const element of glyphs) {
      const after = element.getBoundingClientRect();
      nextPositions.set(element.dataset.motionKey!, after);
      const before = beforePositions.get(element.dataset.motionKey!);
      if (reducedMotion || !before || typeof element.animate !== "function") continue;
      const x = before.x - after.x;
      const y = before.y - after.y;
      if (Math.abs(x) + Math.abs(y) < 1) continue;
      animations.current.push(element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "translate(0, 0)" }], { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" }));
    }
    previousPositions.current = nextPositions;
  }, [contextTool, contextState.subTool, hasSettings]);

  useEffect(() => () => animations.current.forEach(animation => animation.cancel()), []);

  const choose = (subTool: NotesSubTool, command?: NotesCommand) => {
    captureMotion(); setExpandedTool(null);
    if (contextTool === "text" && subTool !== "text-box" && command && state.capabilities.commands[command] === true) onCommand(command);
    else onTool(contextTool, subTool);
  };

  return <div ref={toolbarRef} className={`${styles.toolbar} ${className ?? ""}`} data-notes-toolbar="true" data-notes-shortcut-scope>
    <div className={styles.primary} role="toolbar" aria-label="Notes tools" onKeyDown={moveToolbarFocus}
      style={{ "--primary-columns": primaryTools.map(() => "minmax(32px, var(--primary-track))").join(" ") } as CSSProperties}>
      {primaryTools.map(tool => <IconButton key={tool.id} label={tool.label} icon={tool.icon}
        pressed={state.tool === "select" && state.contextTool === "text" ? tool.id === "text" : state.tool === tool.id} disabled={state.readOnly && !["select", "pan"].includes(tool.id)} className={`${styles.primaryChoice} ${tool.id === "select" || tool.id === "pan" ? styles.navigationChoice : ""}`}
        onClick={() => { captureMotion(); setExpandedTool(tool.id); onTool(tool.id); }}></IconButton>)}
    </div>
    <div ref={secondaryRef} className={`${styles.secondary} ${secondaryVisible && hasSettings ? styles.folded : ""}`} role={secondaryVisible ? "toolbar" : undefined}
      aria-label={secondaryVisible ? `${contextTool === "text" ? "Text" : contextTool === "shapes" ? "Shape" : contextTool === "draw" ? "Drawing" : "Table"} tools and settings` : undefined}
      hidden={!secondaryVisible} aria-hidden={secondaryVisible ? undefined : true} data-notes-secondary-row data-tool={contextTool}
      style={{ "--tool-count": choices.length + (contextTool === "text" && insertOptions.length > 0 ? 1 : 0) } as CSSProperties} onKeyDown={moveToolbarFocus}>
      {secondaryVisible ? <>
      {hasParents ? <div className={`${styles.parents} ${contextTool === "text" ? styles.textInsert : ""}`}>
        {choices.map(choice => <IconButton key={choice.id} label={choice.label} icon={choice.icon} pressed={contextTool === "text" ? choice.id === "check" ? notesListPressed(state, choice.id) : parent === choice.id : parent === choice.id}
          className={styles.parentChoice} motionKey={choice.id} preserveSelection={choice.id === "check"} onClick={() => choose(choice.id, choice.command)}></IconButton>)}
        {contextTool === "text" && insertOptions.length > 0 ? <Dropdown label="More insert options" options={insertOptions} menu className={styles.insertMore}
          onSelect={command => { if (command === "table-insert") onTool("table", "inline"); else onCommand(command as NotesCommand); }}><NotesIcon name="more" /></Dropdown> : null}
      </div> : null}
      {hasSettings || editText && !callout ? <>{hasParents ? <Divider /> : null}<div className={styles.settings} role="group" aria-label={hasSettings ? "Tool settings" : "Text actions"}>
        {hasSettings ? callout ? <>
          {notesStyleAvailable(contextState, "color") ? <PaintControl state={contextState} onStyle={onStyle} shape /> : null}
          {notesStyleAvailable(contextState, "width") ? <>{notesStyleAvailable(contextState, "color") ? <Divider /> : null}<WidthControl state={contextState} onStyle={onStyle} /></> : null}
          {notesStyleAvailable(contextState, "arrowhead") ? <ArrowStyleControl state={contextState} onStyle={onStyle} compact callout /> : notesStyleAvailable(contextState, "lineStyle") ? <ShapeStyleControl state={contextState} onStyle={onStyle} /> : null}
          {editText && !["text", "list"].includes(state.selectionKind) ? <IconButton label="Edit text" icon="text" className={styles.settingChoice} onClick={() => onCommand("edit-text")} /> : null}
        </> : contextTool === "draw" ? <DrawSettings state={contextState} onStyle={onStyle} />
            : contextTool === "shapes" ? <>{notesStyleAvailable(contextState, "color") ? <PaintControl state={contextState} onStyle={onStyle} shape /> : null}{notesStyleAvailable(contextState, "width") ? <>{notesStyleAvailable(contextState, "color") ? <Divider /> : null}<WidthControl state={contextState} onStyle={onStyle} /></> : null}{notesStyleAvailable(contextState, "lineStyle") && !(compact && parent === "arrow" && notesStyleAvailable(contextState, "arrowhead")) ? <ShapeStyleControl state={contextState} onStyle={onStyle} /> : null}{parent === "arrow" && notesStyleAvailable(contextState, "arrowhead") ? <ArrowStyleControl state={contextState} onStyle={onStyle} compact={compact} /> : null}</>
              : <>{state.capabilities.commands["table-row-below"] ? <IconButton label="Add row below" icon="row" className={styles.settingChoice} onClick={() => onCommand("table-row-below")} /> : null}
                {state.capabilities.commands["table-column-right"] ? <IconButton label="Add column right" icon="column" className={styles.settingChoice} onClick={() => onCommand("table-column-right")} /> : null}
                <TableWidthControl state={state} onCommand={onCommand} />
                {tableCommands.length > 0 ? <Dropdown label="Row, column and cell options" options={tableCommands.map(item => ({ value: item.command, label: item.label }))} onSelect={command => onCommand(command as NotesCommand)} menu className={styles.styleControl}><NotesIcon name="more" /></Dropdown> : null}</> : null}
        {editText && !callout ? <IconButton label="Edit text" icon="text" className={styles.settingChoice} onClick={() => onCommand("edit-text")} /> : null}
      </div></> : null}
      </> : null}
    </div>
  </div>;
}

export interface NotesSelectionToolbarProps {
  state: NotesEngineState;
  editorRoot: HTMLElement | null;
  onCommand: NotesToolbarProps["onCommand"];
}

/** Native selection stays owned by the canvas while its formatting UI has focus. */
export function NotesSelectionToolbar({ state, editorRoot, onCommand }: NotesSelectionToolbarProps) {
  const id = useId();
  const toolbar = useRef<HTMLDivElement>(null);
  const selectedRange = useRef<Range | null>(null);
  const selectedNodes = useRef<{ start: Node; end: Node } | null>(null);
  const selectedReverse = useRef(false);
  const editableTarget = useRef<HTMLElement | null>(null);
  const dismissedRange = useRef<Range | null>(null);
  const keyboardEntry = useRef(false);
  const layoutFocus = useRef<string | null>(null);
  const positionSelection = useRef<(() => void) | null>(null);
  const [placement, setPlacement] = useState<{
    left: number; top: number; maxWidth: number; coarse: boolean; portalRoot: HTMLElement;
    layout: "full" | "marks" | "combined"; headingsInMenu: boolean;
    layer: { left: number; top: number; width: number; height: number; position: "absolute" | "fixed"; clipPath: string };
  } | null>(null);
  const marks = NOTES_MARKS.filter(mark => state.capabilities.commands[mark.command] === true);
  const markCount = marks.length;
  const firstMarkLabel = marks[0]?.label ?? "Text style";
  const headings = ["text", "list", "multiple"].includes(state.selectionKind)
    ? [{ value: "insert-body", label: "Body" }, { value: "insert-title", label: "Heading" }].filter(option => state.capabilities.commands[option.value as NotesCommand] === true) : [];
  const lists = notesListChoices(state).filter(choice => choice.command && state.capabilities.commands[choice.command]);
  const alignments = NOTES_ALIGNMENTS.filter(alignment => state.capabilities.commands[alignment.command]);
  const available = !state.readOnly && (marks.length > 0 || headings.length > 0 || lists.length > 0 || alignments.length > 0);
  const heading = state.textKind === "title";
  const list = lists.find(choice => notesListPressed(state, choice.id));
  const alignment = alignments.find(option => option.value === (state.style.alignment ?? "left")) ?? alignments[0];
  const boundary = editorRoot;

  useLayoutEffect(() => {
    if (!editorRoot || !available) return;
    let frame = 0;
    const owner = editorRoot.ownerDocument;
    const sameRange = (a: Range | null, b: Range) => a?.startContainer === b.startContainer && a.startOffset === b.startOffset
      && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
    const containsRange = (range: Range) => range.startContainer.isConnected && range.endContainer.isConnected
      && editorRoot.contains(range.startContainer) && editorRoot.contains(range.endContainer);
    const update = () => {
      frame = 0;
      const selection = owner.getSelection();
      const current = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      const ownsFocus = (owner.activeElement as Element | null)?.closest?.("[data-notes-selection-owner]")?.getAttribute("data-notes-selection-owner") === id;
      const startElement = current?.startContainer.nodeType === Node.ELEMENT_NODE ? current.startContainer as Element : current?.startContainer.parentElement;
      const editingElement = startElement?.closest<HTMLElement>("[contenteditable='true']");
      const editingRoot = editingElement ? editingHost(editingElement, editorRoot) : null;
      const caretEditing = Boolean(editingRoot && editorRoot.contains(editingRoot) && editingRoot.contains(owner.activeElement));
      const held = selectedRange.current;
      const nodes = selectedNodes.current;
      const heldValid = held && nodes && nodes.start.isConnected && nodes.end.isConnected
        && held.startContainer === nodes.start && held.endContainer === nodes.end && containsRange(held);
      const range = current && (!current.collapsed || caretEditing) && containsRange(current) ? current : ownsFocus && heldValid ? held : null;
      if (!range || !containsRange(range) || sameRange(dismissedRange.current, range) || typeof range.getBoundingClientRect !== "function") {
        if (!ownsFocus) { selectedRange.current = null; selectedNodes.current = null; }
        setPlacement(null);
        return;
      }
      let rect = range.getBoundingClientRect();
      const rangeElement = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement;
      const editable = rangeElement?.closest<HTMLElement>("[contenteditable='true']");
      if (!rect.width && !rect.height) rect = editable?.getBoundingClientRect() ?? rect;
      if (!rect.width && !rect.height) { setPlacement(null); return; }
      // Range endpoints are ordered; keep the native anchor/focus direction while controls own focus.
      if (current === range && (!ownsFocus || !heldValid || !sameRange(held, range))) {
        selectedReverse.current = Boolean(selection && !range.collapsed && selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset);
      }
      selectedRange.current = range.cloneRange();
      selectedNodes.current = { start: range.startContainer, end: range.endContainer };
      const focused = owner.activeElement;
      if (focused instanceof HTMLElement && editorRoot.contains(focused) && (focused.isContentEditable || focused.getAttribute("contenteditable") === "true")) {
        editableTarget.current = focused;
      } else if (editable && editorRoot.contains(editable) && (!editableTarget.current?.isConnected || !editorRoot.contains(editableTarget.current))) {
        // Nested native rich-text roots are editable but may not be independently focusable.
        editableTarget.current = editingHost(editable, editorRoot);
      }
      const { left, top, right, bottom } = popupBounds(editorRoot, boundary);
      const maxWidth = right - left - 16;
      const maxHeight = bottom - top - 16;
      const controlWidth = coarse ? 44 : 32;
      const rowHeight = coarse ? 44 : 34;
      if (maxWidth < controlWidth + 12 || maxHeight < rowHeight + 8 || rect.bottom < top || rect.top > bottom || rect.right < left || rect.left > right) { setPlacement(null); return; }
      const widths = [...(headings.length ? [76] : []), ...Array.from({ length: markCount }, () => controlWidth), ...(lists.length ? [controlWidth] : []), ...(alignments.length ? [controlWidth] : [])];
      let rows = 1; let rowWidth = 0;
      for (const width of widths) {
        if (rowWidth && rowWidth + width > maxWidth - 12) { rows++; rowWidth = 0; }
        rowWidth += width;
      }
      const groupedWidth = (headings.length ? 76 : 0) + (markCount ? controlWidth : 0) + (lists.length ? controlWidth : 0) + (alignments.length ? controlWidth : 0) + 12;
      const layout = rows === 1 && widths.every(width => width <= maxWidth - 12) && rowHeight + 8 <= maxHeight ? "full" as const : groupedWidth <= maxWidth ? "marks" as const : "combined" as const;
      const headingsInMenu = layout === "combined" && headings.length > 0 && 76 + controlWidth + 12 > maxWidth;
      if (ownsFocus && toolbar.current && toolbar.current.dataset.notesSelectionLayout !== layout) {
        const label = (owner.activeElement as HTMLElement)?.closest("button")?.getAttribute("aria-label") ?? "Text style";
        layoutFocus.current = layout === "combined" && (label !== "Text style" || headingsInMenu) ? "More formatting"
          : layout === "marks" && NOTES_MARKS.some(mark => mark.label === label) ? "Text emphasis"
            : layout === "full" && ["Text emphasis", "More formatting"].includes(label) ? firstMarkLabel : label;
      }
      const canvasRect = editorRoot.getBoundingClientRect();
      const canvas = canvasRect.width > 0 && canvasRect.height > 0 ? canvasRect : { left, top, right, bottom, width: right - left, height: bottom - top };
      const portalRoot = editorRoot.parentElement ?? owner.body;
      const origin = portalRoot === owner.body ? { left: 0, top: 0 } : portalRoot.getBoundingClientRect();
      const layer = {
        left: canvas.left - origin.left, top: canvas.top - origin.top, width: canvas.width, height: canvas.height,
        position: portalRoot === owner.body ? "fixed" as const : "absolute" as const,
        clipPath: `inset(${Math.max(0, top - canvas.top)}px ${Math.max(0, canvas.right - right)}px ${Math.max(0, canvas.bottom - bottom)}px ${Math.max(0, left - canvas.left)}px)`,
      };
      const measured = toolbar.current?.dataset.notesSelectionLayout === layout ? toolbar.current.getBoundingClientRect() : null;
      const expectedWidth = layout === "full" ? widths.reduce((sum, width) => sum + width, 12) : layout === "marks" ? groupedWidth : (headings.length && !headingsInMenu ? 76 : 0) + controlWidth + 12;
      const width = Math.min(measured?.width || expectedWidth, maxWidth);
      const height = measured?.height || (layout === "full" ? rows * rowHeight : rowHeight) + 8;
      const above = rect.top - height - 8;
      const below = rect.bottom + 8;
      const next = {
        left: Math.max(left + 8, Math.min(right - width - 8, rect.left + rect.width / 2 - width / 2)) - canvas.left,
        top: (coarse ? Math.max(top + 8, bottom - height - 8) : above >= top + 8 ? above : Math.min(bottom - height - 8, Math.max(top + 8, below))) - canvas.top,
        maxWidth,
        coarse,
        layout,
        headingsInMenu,
        portalRoot,
        layer,
      };
      setPlacement(current => current && current.left === next.left && current.top === next.top && current.maxWidth === next.maxWidth && current.coarse === next.coarse && current.layout === next.layout && current.headingsInMenu === next.headingsInMenu
        && current.portalRoot === next.portalRoot && current.layer.left === layer.left && current.layer.top === layer.top && current.layer.width === layer.width
        && current.layer.height === layer.height && current.layer.position === layer.position && current.layer.clipPath === layer.clipPath ? current : next);
      if (!toolbar.current) frame = requestAnimationFrame(update);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    positionSelection.current = schedule;
    const enterFormatting = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "F10" || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !editorRoot.contains(owner.activeElement)) return;
      event.preventDefault(); event.stopPropagation();
      dismissedRange.current = null;
      keyboardEntry.current = true;
      update();
      const first = toolbar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (first) {
        keyboardEntry.current = false;
        first.focus({ preventScroll: true });
      }
    };
    update();
    const dialog = editorRoot.closest("dialog");
    const observer = dialog ? new MutationObserver(schedule) : null;
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    resize?.observe(editorRoot);
    if (dialog) observer?.observe(dialog, { attributes: true, attributeFilter: ["data-notes-expanded", "open"] });
    owner.addEventListener("selectionchange", schedule);
    owner.addEventListener("focusin", schedule);
    editorRoot.addEventListener("keydown", enterFormatting, true);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    return () => {
      positionSelection.current = null;
      observer?.disconnect();
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      owner.removeEventListener("selectionchange", schedule);
      owner.removeEventListener("focusin", schedule);
      editorRoot.removeEventListener("keydown", enterFormatting, true);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }, [editorRoot, boundary, available, state.selectionKind, markCount, firstMarkLabel, headings.length, lists.length, alignments.length, id]);

  // Native camera changes emit public state updates while the sheet pans through transforms.
  useLayoutEffect(() => { positionSelection.current?.(); }, [state]);
  useLayoutEffect(() => { positionSelection.current?.(); }, [placement?.layout, placement?.headingsInMenu]);

  useLayoutEffect(() => {
    if (placement && layoutFocus.current) {
      const buttons = [...toolbar.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []];
      const target = buttons.find(button => button.getAttribute("aria-label") === layoutFocus.current) ?? buttons[0];
      layoutFocus.current = null;
      target?.focus({ preventScroll: true });
    }
    if (placement && keyboardEntry.current) {
      toolbar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
      keyboardEntry.current = false;
    }
  }, [placement]);

  const selectionOwnerControl = () => {
    const focused = editorRoot?.ownerDocument.activeElement;
    return focused instanceof HTMLElement && focused.closest("[data-notes-selection-owner]")?.getAttribute("data-notes-selection-owner") === id ? focused : null;
  };
  const restoreSelection = () => {
    const range = selectedRange.current;
    const nodes = selectedNodes.current;
    if (!range || !nodes || range.startContainer !== nodes.start || range.endContainer !== nodes.end
      || !nodes.start.isConnected || !nodes.end.isConnected || !editorRoot?.contains(nodes.start) || !editorRoot.contains(nodes.end)) return false;
    const selection = editorRoot.ownerDocument.getSelection();
    if (!selection) return false;
    const control = selectionOwnerControl();
    const reverse = selectedReverse.current;
    if (typeof selection.setBaseAndExtent === "function") {
      selection.setBaseAndExtent(reverse ? range.endContainer : range.startContainer, reverse ? range.endOffset : range.startOffset,
        reverse ? range.startContainer : range.endContainer, reverse ? range.startOffset : range.endOffset);
    } else {
      if (reverse && typeof selection.extend !== "function") return false;
      selection.removeAllRanges();
      selection.addRange(range.cloneRange());
      if (reverse) {
        selection.collapse(range.endContainer, range.endOffset);
        selection.extend(range.startContainer, range.startOffset);
      }
    }
    // Chromium may focus an editing host when setting DOM anchor/focus endpoints.
    if (control?.isConnected) control.focus({ preventScroll: true });
    return true;
  };
  const run = (command: NotesCommand) => {
    const control = selectionOwnerControl();
    if (!state.readOnly && state.capabilities.commands[command] && restoreSelection()) {
      try { onCommand(command); }
      finally { if (control?.isConnected) control.focus({ preventScroll: true }); }
    }
  };
  const returnToEditor = () => {
    const cached = editableTarget.current;
    const range = selectedRange.current;
    const focusNode = selectedReverse.current ? range?.startContainer : range?.endContainer;
    const focusElement = focusNode?.nodeType === Node.ELEMENT_NODE ? focusNode as Element : focusNode?.parentElement;
    const editable = focusElement?.closest<HTMLElement>("[contenteditable='true']");
    const target = cached?.isConnected && editorRoot?.contains(cached) && (cached.isContentEditable || cached.getAttribute("contenteditable") === "true")
      ? cached : editable && editorRoot?.contains(editable) ? editingHost(editable, editorRoot) : editorRoot;
    target?.focus({ preventScroll: true });
    restoreSelection();
  };

  if (!available || !placement) return null;
  const markOptions = marks.map(mark => ({ value: mark.command, label: mark.label, preview: <NotesIcon name={mark.icon} />, pressed: notesMarkPressed(state, mark.command) }));
  const combinedOptions = [
    ...(placement.headingsInMenu ? headings : []),
    ...markOptions,
    ...lists.map(choice => ({ value: choice.command!, label: choice.label, preview: <NotesIcon name={choice.icon} />, pressed: notesListPressed(state, choice.id) })),
    ...alignments.map(option => ({ value: option.command, label: option.label, preview: <NotesIcon name={option.icon} />, pressed: option === alignment })),
  ];
  return createPortal(<div className={styles.selectionLayer} data-notes-selection-layer style={placement.layer}>
    <div ref={toolbar} className={`${styles.selectionToolbar} ${placement.coarse ? styles.keyboardAccessory : ""} ${placement.layout !== "full" ? styles.selectionCompact : ""}`}
    role="toolbar" aria-label="Selected text formatting" data-notes-shortcut-scope data-notes-selection-owner={id}
    data-notes-selection-layout={placement.layout}
    aria-keyshortcuts="Alt+F10" style={{ left: placement.left, top: placement.top, maxWidth: placement.maxWidth }} onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        dismissedRange.current = selectedRange.current?.cloneRange() ?? null;
        returnToEditor(); setPlacement(null);
      } else if (event.key === "Tab") {
        event.preventDefault(); event.stopPropagation(); returnToEditor();
      } else moveToolbarFocus(event);
    }}>
    {headings.length > 0 && !placement.headingsInMenu ? <Dropdown label="Text style" value={heading ? "insert-title" : "insert-body"} options={headings}
      className={styles.headingControl} selectionContext boundary={boundary} placementKey={placement} onSelect={command => run(command as NotesCommand)}>
      <span>{heading ? "Heading" : "Body"}</span>
    </Dropdown> : null}
    {placement.layout === "combined" ? <Dropdown label="More formatting" options={combinedOptions} menu className={styles.styleControl}
      selectionContext boundary={boundary} placementKey={placement} onSelect={command => run(command as NotesCommand)}><NotesIcon name="more" /></Dropdown>
      : placement.layout === "marks" ? marks.length > 0 ? <Dropdown label="Text emphasis" options={markOptions} menu className={styles.styleControl}
        selectionContext boundary={boundary} placementKey={placement} onSelect={command => run(command as NotesCommand)}><NotesIcon name="bold" /></Dropdown> : null
      : marks.map(mark => <IconButton key={mark.command} label={mark.label} icon={mark.icon} pressed={notesMarkPressed(state, mark.command)}
        className={styles.settingChoice} preserveSelection onClick={() => run(mark.command)} />)}
    {lists.length > 0 && placement.layout !== "combined" ? <Dropdown label="List style" value={list?.command} options={lists.map(choice => ({ value: choice.command!, label: choice.label, preview: <NotesIcon name={choice.icon} /> }))}
      className={styles.styleControl} selectionContext boundary={boundary} placementKey={placement} onSelect={command => run(command as NotesCommand)}>
      <NotesIcon name={list?.icon ?? "lists"} />
    </Dropdown> : null}
    {alignment && placement.layout !== "combined" ? <Dropdown label="Text alignment" value={alignment.command} options={alignments.map(option => ({ value: option.command, label: option.label, preview: <NotesIcon name={option.icon} /> }))}
      className={styles.styleControl} selectionContext boundary={boundary} placementKey={placement} onSelect={command => run(command as NotesCommand)}>
      <NotesIcon name={alignment.icon} />
    </Dropdown> : null}
  </div></div>, placement.portalRoot);
}

export function NotesToolbarControls({ state, onUndo, onRedo, onZoom, onFit, onHome, showZoom = true, compactZoom = false, className }: NotesToolbarControlsProps) {
  const zoomControls = <>
    <IconButton label="Zoom out" icon="minus" disabled={state.zoom <= .1} onClick={() => onZoom(Math.max(.1, state.zoom / 1.2))} />
    <span className={styles.zoomValue} aria-label={`Zoom ${Math.round(state.zoom * 100)} percent`}>{Math.round(state.zoom * 100)}%</span>
    <IconButton label="Zoom in" icon="plus" disabled={state.zoom >= 4} onClick={() => onZoom(Math.min(4, state.zoom * 1.2))} />
    <IconButton label="Fit content" icon="fit" onClick={onFit} />
    {onHome ? <IconButton label="Go to start" icon="home" onClick={onHome} /> : null}
  </>;
  return <div className={`${styles.controls} ${className ?? ""}`} role="toolbar" aria-label="Canvas history and zoom" data-notes-shortcut-scope onKeyDown={moveToolbarFocus}>
    <div className={styles.navigation}>
      <div className={styles.history} role="group" aria-label="History">
        <IconButton label="Undo" icon="undo" disabled={state.readOnly || !state.canUndo} onClick={onUndo} />
        <IconButton label="Redo" icon="redo" disabled={state.readOnly || !state.canRedo} onClick={onRedo} />
      </div>
    </div>
    {showZoom ? compactZoom ? <Dropdown label="Canvas zoom" className={styles.compactZoom}
      content={<div className={styles.zoom} role="group" aria-label="Canvas zoom">{zoomControls}</div>}>
      <span>{Math.round(state.zoom * 100)}%</span>
    </Dropdown> : <div className={styles.zoom} role="group" aria-label="Canvas zoom">{zoomControls}</div> : null}
  </div>;
}
