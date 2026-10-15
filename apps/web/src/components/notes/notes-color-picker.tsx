"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { NOTES_COLOR_GRID, notesColorSwatch, notesHexToHsv, notesHsvToHex, notesNormalizeHex, type NotesHsv } from "./notes-toolbar-model";
import styles from "./notes-color-picker.module.css";

// Adapted from the approved Survey CompactColorPicker and Notes study bridge.
// Its palette, compact scale, joined footer, and HSV view stay shared.
const PRESETS = ["#ff0000", "#0000ff", "#000000", "#ffffff", "#f97316", "#22c55e", "#0ea5e9", "#a855f7"];
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

interface PickerDraft {
  sourceColor: string;
  sourceOpacity: number;
  color: string;
  alpha: number;
  transparent: boolean;
  hsv: NotesHsv;
  dragging: boolean;
}

export interface NotesColorPickerProps {
  color: string;
  opacity: number;
  onChange: (hex: string, opacity: number, meta?: { phase: "preview" | "commit" }) => void;
  showOpacity?: boolean;
  tabs?: { active: "fill" | "border"; onSelect: (tab: "fill" | "border") => void };
  matchFill?: { color: string; opacity: number };
}

type DragKind = "sv" | "hue" | "alpha";
type EyeDropperConstructor = new () => { open: (options?: { signal?: AbortSignal }) => Promise<{ sRGBHex: string }> };

function Check() {
  return <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function Swatch({ color, selected, square, label, children, hideCheck, tabIndex = 0, onFocus, onClick }: {
  color: string; selected: boolean; square?: boolean; label?: string; children?: React.ReactNode; hideCheck?: boolean; tabIndex?: number; onFocus?: () => void; onClick: () => void;
}) {
  const ink = notesColorSwatch(color);
  return <button type="button" data-swatch="true" className={`${styles.swatch} ${square ? styles.square : ""}`} aria-label={label ?? color}
    title={label ?? color} aria-pressed={selected} data-selected={selected} tabIndex={tabIndex} onFocus={onFocus} onPointerDown={event => { if (event.pointerType === "mouse") event.preventDefault(); }}
    style={{ "--swatch-ring": color === "transparent" ? "#ffffff" : ink.ring, "--check-ink": ink.check } as CSSProperties} onClick={onClick}>
    <span className={styles.swatchFill} style={{ ...(color === "transparent" ? {} : { background: color }), boxShadow: ink.hairline ? "inset 0 0 0 1px #ffffff38" : undefined }}>
      {children ?? (selected && !hideCheck ? <span className={styles.check}><Check /></span> : null)}
    </span>
  </button>;
}

export function NotesColorPicker({ color, opacity, onChange, showOpacity = true, tabs, matchFill }: NotesColorPickerProps) {
  const id = useId();
  const [mode, setMode] = useState<"grid" | "spectrum">("grid");
  const [draft, setDraft] = useState<PickerDraft>(() => ({ sourceColor: color, sourceOpacity: opacity, color: notesNormalizeHex(color) ?? "#000000", alpha: opacity > 0 ? clamp(opacity) : 1, transparent: opacity <= 0, hsv: notesHexToHsv(color), dragging: false }));
  const [hexInput, setHexInput] = useState<string | null>(null);
  const [presetFocus, setPresetFocus] = useState(() => Math.max(0, PRESETS.indexOf(notesNormalizeHex(color) ?? "#000000")));
  const [gridFocus, setGridFocus] = useState(0);
  const [status, setStatus] = useState("");
  const [readout, setReadout] = useState<{ kind: "hue" | "alpha"; x: number; value: number } | null>(null);
  const changeRef = useRef(onChange);
  const drag = useRef<{ id: number; kind: DragKind; color: string; alpha: number; frame: number } | null>(null);
  const eyeAbort = useRef<AbortController | null>(null);
  useEffect(() => { changeRef.current = onChange; }, [onChange]);

  // External updates and paint-tab switches reconcile the local draft; echoes
  // during a pointer drag cannot pull the thumb behind the pointer.
  if (!draft.dragging && (draft.sourceColor !== color || draft.sourceOpacity !== opacity)) {
    const normalized = notesNormalizeHex(color) ?? "#000000";
    setDraft({ ...draft, sourceColor: color, sourceOpacity: opacity, color: normalized, hsv: normalized === draft.color ? draft.hsv : notesHexToHsv(normalized), alpha: opacity > 0 ? clamp(opacity) : draft.alpha, transparent: opacity <= 0 });
  }

  const finishDrag = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    if (active.frame) cancelAnimationFrame(active.frame);
    changeRef.current(active.color, active.alpha, { phase: "commit" });
    setDraft(previous => ({ ...previous, dragging: false }));
  }, []);

  useEffect(() => {
    if (!draft.dragging) return;
    const finish = (event: globalThis.PointerEvent) => { if (drag.current?.id === event.pointerId) finishDrag(); };
    const hidden = () => { if (document.hidden) finishDrag(); };
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("blur", finishDrag);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("blur", finishDrag);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [draft.dragging, finishDrag]);

  useEffect(() => () => { finishDrag(); eyeAbort.current?.abort(); }, [finishDrag]);

  const publish = (hex: string, alpha: number, hsv = notesHexToHsv(hex)) => {
    const nextAlpha = clamp(alpha);
    setHexInput(null);
    setDraft(previous => ({ ...previous, color: hex, hsv, transparent: nextAlpha === 0, alpha: nextAlpha || previous.alpha }));
    const active = drag.current;
    if (!active) { changeRef.current(hex, nextAlpha); return; }
    active.color = hex;
    active.alpha = nextAlpha;
    if (!active.frame) active.frame = requestAnimationFrame(() => {
      active.frame = 0;
      if (drag.current === active) changeRef.current(active.color, active.alpha, { phase: "preview" });
    });
  };

  const applyHex = (hex: string) => publish(hex, draft.alpha);
  const updatePointer = (kind: DragKind, event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = clamp((event.clientX - rect.left - (kind === "sv" ? 8 : 6)) / Math.max(1, rect.width - (kind === "sv" ? 16 : 12)));
    if (kind === "alpha") publish(draft.color, x, draft.hsv);
    else {
      const hsv = kind === "hue" ? { ...draft.hsv, h: x * 360 }
        : { ...draft.hsv, s: x * 100, v: (1 - clamp((event.clientY - rect.top - 8) / Math.max(1, rect.height - 16))) * 100 };
      publish(notesHsvToHex(hsv), draft.alpha, hsv);
    }
  };

  const beginDrag = (kind: DragKind, event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    setReadout(null);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { id: event.pointerId, kind, color: draft.color, alpha: draft.transparent ? 0 : draft.alpha, frame: 0 };
    setDraft(previous => ({ ...previous, dragging: true }));
    updatePointer(kind, event);
  };

  const sliderKey = (kind: DragKind, event: KeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(key)) return;
    event.preventDefault(); event.stopPropagation();
    const step = key === "PageUp" ? 10 : key === "PageDown" ? -10 : key === "ArrowRight" || key === "ArrowUp" ? 1 : -1;
    if (kind === "alpha") publish(draft.color, key === "Home" ? 0 : key === "End" ? 1 : clamp(draft.alpha + step / 100), draft.hsv);
    else {
      const hsv = kind === "hue" ? { ...draft.hsv, h: key === "Home" ? 0 : key === "End" ? 360 : clamp(draft.hsv.h + step, 0, 360) }
        : { ...draft.hsv, s: key === "Home" ? 0 : key === "End" ? 100 : clamp(draft.hsv.s + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0), 0, 100),
          v: clamp(draft.hsv.v + (key === "ArrowUp" ? 1 : key === "ArrowDown" ? -1 : key === "PageUp" ? 10 : key === "PageDown" ? -10 : 0), 0, 100) };
      publish(notesHsvToHex(hsv), draft.alpha, hsv);
    }
  };

  const moveSwatchFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-swatch="true"]')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault(); event.stopPropagation();
    const columns = Number.parseInt(getComputedStyle(event.currentTarget).getPropertyValue("--swatch-columns"), 10) || 8;
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "ArrowDown" ? columns : -columns) + buttons.length) % buttons.length;
    const target = buttons[next];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };

  const moveTabFocus = (event: KeyboardEvent<HTMLButtonElement>, select: (index: number) => void) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = [...event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>("button")];
    const index = buttons.indexOf(event.currentTarget);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + 1) % buttons.length;
    event.preventDefault(); event.stopPropagation();
    finishDrag(); select(next); buttons[next]?.focus({ preventScroll: true });
  };

  const track = (kind: "hue" | "alpha") => {
    const value = kind === "hue" ? draft.hsv.h : draft.alpha * 100;
    const max = kind === "hue" ? 360 : 100;
    const disabled = kind === "alpha" && draft.transparent;
    return <div role="slider" tabIndex={disabled ? -1 : 0} aria-label={kind === "hue" ? "Hue" : "Opacity"} aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-valuetext={`${Math.round(value)}${kind === "hue" ? " degrees" : " percent"}`} aria-disabled={disabled || undefined}
      className={`${styles.track} ${kind === "hue" ? styles.hue : styles.alpha}`} onKeyDown={event => { if (!disabled) sliderKey(kind, event); }}
      onPointerDown={event => { if (!disabled) beginDrag(kind, event); }} onPointerMove={event => {
        if (disabled) return;
        if (drag.current?.id === event.pointerId && drag.current.kind === kind) updatePointer(kind, event);
        else if (event.pointerType === "mouse" && !event.buttons) {
          const rect = event.currentTarget.getBoundingClientRect();
          const fraction = clamp((event.clientX - rect.left - 6) / Math.max(1, rect.width - 12));
          setReadout({ kind, x: 6 + fraction * (rect.width - 12), value: Math.round(fraction * max) });
        }
      }} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag} onPointerLeave={() => setReadout(null)}
      style={kind === "alpha" ? { "--current-color": draft.color } as CSSProperties : undefined}>
      <span className={styles.thumb} style={{ left: `calc(6px + (100% - 12px) * ${value / max})`, background: kind === "hue" ? `hsl(${draft.hsv.h} 100% 50%)` : draft.color, transition: draft.dragging ? "none" : undefined }} />
      {readout?.kind === kind ? <span className={styles.readout} style={{ left: readout.x }}>{readout.value}</span> : null}
    </div>;
  };

  const EyeDropper = typeof window === "undefined" ? undefined : (window as typeof window & { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  const screenColor = async () => {
    if (!EyeDropper) return;
    eyeAbort.current?.abort();
    const controller = new AbortController();
    eyeAbort.current = controller;
    setStatus("");
    try { const result = await new EyeDropper().open({ signal: controller.signal }); const hex = notesNormalizeHex(result.sRGBHex); if (hex) applyHex(hex); }
    catch (error) { if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError")) setStatus("Color sampling could not finish. Try again."); }
  };

  return <div className={styles.picker} data-notes-color-picker="true" data-notes-shortcut-scope>
    {tabs ? <div className={styles.tabs} role="tablist" aria-label="Paint channel">
      {(["fill", "border"] as const).map(tab => <button key={tab} type="button" role="tab" aria-selected={tabs.active === tab} tabIndex={tabs.active === tab ? 0 : -1} aria-controls={`${id}-paint`} onPointerDown={event => { if (event.pointerType === "mouse") event.preventDefault(); }} onKeyDown={event => moveTabFocus(event, index => tabs.onSelect(index === 0 ? "fill" : "border"))} onClick={() => { finishDrag(); setHexInput(null); tabs.onSelect(tab); }}>{tab === "fill" ? "Fill" : "Border"}</button>)}
    </div> : null}
    <div id={`${id}-paint`} role={tabs ? "tabpanel" : undefined} aria-label={tabs ? tabs.active === "fill" ? "Fill paint" : "Border paint" : undefined}>
      <div className={styles.presets} role="group" aria-label="Preset colors" onKeyDown={moveSwatchFocus}>
        {PRESETS.map((preset, index) => <Swatch key={preset} color={preset} selected={!draft.transparent && draft.color.toLowerCase() === preset} tabIndex={presetFocus === index ? 0 : -1} onFocus={() => setPresetFocus(index)} onClick={() => { setPresetFocus(index); applyHex(preset); }} />)}
      </div>
      <div id={`${id}-colors`} className={styles.colorArea} role="tabpanel" aria-label={mode === "grid" ? "Color grid" : "Color spectrum"}>
        {mode === "grid" ? <div className={styles.grid} role="group" aria-label="Color grid" onKeyDown={moveSwatchFocus}>
          {NOTES_COLOR_GRID.map((cell, index) => index === 0 && showOpacity ? <Swatch key="first" square color={matchFill ? matchFill.color : "transparent"}
            tabIndex={gridFocus === index ? 0 : -1} onFocus={() => setGridFocus(index)}
            selected={matchFill ? !draft.transparent && draft.color === matchFill.color.toLowerCase() && Math.abs(draft.alpha - matchFill.opacity) < .01 : draft.transparent}
            label={matchFill ? "Match fill color and opacity" : "Transparent"} hideCheck onClick={() => { setGridFocus(index); if (matchFill) publish(matchFill.color, matchFill.opacity); else publish(draft.color, 0, draft.hsv); }}>
            {matchFill ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 8h12M6 12h12M6 16h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg> : undefined}
          </Swatch> : <Swatch key={`${cell}-${index}`} square color={cell} selected={!draft.transparent && draft.color === cell} tabIndex={gridFocus === index ? 0 : -1} onFocus={() => setGridFocus(index)} onClick={() => { setGridFocus(index); applyHex(cell); }} />)}
        </div> : <div className={styles.spectrum}>
          <div className={styles.sv} role="slider" tabIndex={0} aria-label="Saturation and brightness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(draft.hsv.s)} aria-valuetext={`${Math.round(draft.hsv.s)} percent saturation, ${Math.round(draft.hsv.v)} percent brightness`} aria-describedby={`${id}-sv-help`}
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${draft.hsv.h} 100% 50%))` }}
            onKeyDown={event => sliderKey("sv", event)} onPointerDown={event => beginDrag("sv", event)} onPointerMove={event => { if (drag.current?.id === event.pointerId && drag.current.kind === "sv") updatePointer("sv", event); }} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}>
            <span className={styles.svThumb} style={{ left: `calc(8px + (100% - 16px) * ${draft.hsv.s / 100})`, top: `calc(8px + (100% - 16px) * ${1 - draft.hsv.v / 100})` }} />
          </div>{track("hue")}
        </div>}
      </div>
      {showOpacity ? <div className={styles.opacity}><span>Opacity</span>{track("alpha")}</div> : null}
    </div>
    <div className={styles.footer}>
      <div className={styles.modeTabs} role="tablist" aria-label="Color view">
        <button type="button" role="tab" aria-label="Preset colors" title="Preset colors" aria-selected={mode === "grid"} tabIndex={mode === "grid" ? 0 : -1} aria-controls={`${id}-colors`} onPointerDown={event => { if (event.pointerType === "mouse") event.preventDefault(); }} onKeyDown={event => moveTabFocus(event, index => setMode(index === 0 ? "grid" : "spectrum"))} onClick={() => { finishDrag(); setMode("grid"); }}><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg></button>
        <button type="button" role="tab" aria-label="Color spectrum" title="Color spectrum" aria-selected={mode === "spectrum"} tabIndex={mode === "spectrum" ? 0 : -1} aria-controls={`${id}-colors`} onPointerDown={event => { if (event.pointerType === "mouse") event.preventDefault(); }} onKeyDown={event => moveTabFocus(event, index => setMode(index === 0 ? "grid" : "spectrum"))} onClick={() => { finishDrag(); setMode("spectrum"); }}><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z" /></svg></button>
      </div>
      <div className={styles.fields}>
        <button className={styles.dropper} type="button" aria-label="Pick a color from the screen" disabled={!EyeDropper} title={EyeDropper ? "Pick a color from the screen" : "Screen color sampling needs Chrome or Edge"} onPointerDown={event => { if (event.pointerType === "mouse") event.preventDefault(); }} onClick={() => void screenColor()}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l2-5L17 4a2.1 2.1 0 0 1 3 3L9 18Z" /></svg>
        </button><span className={styles.hash}>#</span><input aria-label="Hex color" spellCheck={false} maxLength={7} value={hexInput ?? draft.color.slice(1)}
          onChange={event => { const input = event.target.value.replace(/^#/, ""); setHexInput(input); if (/^[0-9a-f]{6}$/i.test(input)) applyHex(`#${input.toLowerCase()}`); }}
          onBlur={() => { const hex = hexInput === null ? null : notesNormalizeHex(hexInput); if (hex) applyHex(hex); setHexInput(null); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); const hex = notesNormalizeHex(hexInput ?? draft.color); if (hex) applyHex(hex); else setStatus("Enter three or six hexadecimal color digits."); } }} />
        {showOpacity ? <><input className={styles.percent} aria-label="Opacity percentage" type="text" inputMode="numeric" value={Math.round(draft.alpha * 100)} onChange={event => { if (/^\d{1,3}$/.test(event.target.value)) publish(draft.color, clamp(Number(event.target.value) / 100), draft.hsv); }} /><span className={styles.percentSign}>%</span></> : null}
      </div>
    </div><span id={`${id}-sv-help`} className={styles.visuallyHidden}>Left and right adjust saturation. Up and down adjust brightness. Page Up and Page Down adjust brightness by ten percent.</span><span role="status" className={status ? styles.status : styles.visuallyHidden}>{status}</span>
  </div>;
}
