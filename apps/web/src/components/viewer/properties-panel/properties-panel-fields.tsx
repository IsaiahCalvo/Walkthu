"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/vendor/survey-viewer/src/Icons";
import { MARK_NOTE_MAX } from "@/vendor/survey-viewer/src/utils/markNote";
import { MARK_SUBJECT_MAX } from "@/vendor/survey-viewer/src/utils/markSubject";
import { formatPt, parseTyped } from "./properties-panel-model";

// The parts of Survey's properties panel (src/components/SelectionPropertiesPanel.jsx):
// a section that folds, a number box, the Subject and Note boxes and a slider.
// The boxes keep what is typed to themselves until it is saved, so a change
// that arrives while someone types never takes the words from under them.
// `pick` names the picked marks: another pick shows its own reading, also when
// that is the same as the last one's.

/** A box in the copy that is sliding away writes nothing: its marks are no longer picked. */
const isLeaving = (element: Element | null) => Boolean(element?.closest("[data-leaving], [inert]"));

export function PanelSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="props-panel__section" data-props-section={id}>
      <button type="button" className="props-panel__section-head" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
        <span>{title}</span>
        <Icon name="chevronDown" size={14} className={undefined} style={{ transform: open ? "none" : "rotate(-90deg)" }} />
      </button>
      {open ? <div className="props-panel__section-body">{children}</div> : null}
    </section>
  );
}

/** Enter, Tab and a click away save; Escape puts back; Up and Down step 1 at once. */
export function NumberBox({
  label,
  pick,
  value,
  placeholder,
  disabled,
  unit,
  onCommit,
}: {
  label: string;
  pick: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  unit?: string;
  /** False when nothing came of it: the box goes back to its reading. */
  onCommit: (value: number) => boolean;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current && ref.current) ref.current.value = value;
  }, [pick, value]);
  const commit = (input: HTMLInputElement) => {
    editing.current = false;
    if (isLeaving(input)) return;
    const typed = parseTyped(input.value);
    if (typed === null || !onCommit(typed)) input.value = value;
  };
  return (
    <label className="props-panel__field">
      <span className="props-panel__field-label">{label}</span>
      <input
        ref={ref}
        className="props-panel__number"
        type="text"
        inputMode="decimal"
        aria-label={label}
        defaultValue={value}
        placeholder={placeholder}
        disabled={disabled}
        data-props-field={label}
        onFocus={() => { editing.current = true; }}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          const input = event.currentTarget;
          if (event.key === "Enter") {
            event.preventDefault();
            input.blur();
          } else if (event.key === "Escape") {
            input.value = value;
            input.blur();
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const next = (parseTyped(input.value) ?? parseTyped(value) ?? 0) + (event.key === "ArrowUp" ? 1 : -1);
            input.value = formatPt(next);
            onCommit(next);
          }
        }}
      />
      {unit ? <span className="props-panel__unit" aria-hidden="true">{unit}</span> : null}
    </label>
  );
}

/** Enter and a click away save; Escape puts back. A null value is a pick of marks that differ. */
export function SubjectBox({ pick, value, placeholder, onCommit }: { pick: string; value: string | null; placeholder: string; onCommit: (text: string) => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  const editing = useRef(false);
  const shown = value ?? "";
  useEffect(() => {
    if (!editing.current && ref.current) ref.current.value = shown;
  }, [pick, shown]);
  return (
    <label className="props-panel__field props-panel__subject">
      <span className="props-panel__field-label">Subject</span>
      <input
        ref={ref}
        className="props-panel__number"
        type="text"
        aria-label="Subject"
        maxLength={MARK_SUBJECT_MAX}
        defaultValue={shown}
        placeholder={value === null ? "Mixed" : placeholder}
        data-props-subject=""
        onFocus={() => { editing.current = true; }}
        onBlur={(event) => {
          if (!editing.current) return;
          editing.current = false;
          const typed = event.currentTarget.value;
          // A mixed pick left blank keeps each mark's own subject.
          if (isLeaving(event.currentTarget) || (value === null && !typed.trim())) return;
          if (typed !== shown) onCommit(typed);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            editing.current = false;
            event.currentTarget.value = shown;
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

const NOTE_SAVE_PAUSE_MS = 700;

/**
 * Several lines: Enter starts a new one. It saves after a short pause in
 * typing, on a click away and on Ctrl or Cmd + Enter; Escape puts back the
 * note as it was when the box was entered.
 */
export function NoteBox({ pick, value, onCommit }: { pick: string; value: string | null; onCommit: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const editing = useRef(false);
  const saved = useRef(value ?? "");
  const entered = useRef(value ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  });
  useEffect(() => {
    saved.current = value ?? "";
    if (!editing.current && ref.current) ref.current.value = value ?? "";
  }, [pick, value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const write = (text: string) => {
    if (text === saved.current) return;
    saved.current = text;
    commitRef.current(text);
  };
  const save = () => {
    clearTimeout(timer.current);
    const typed = ref.current?.value ?? "";
    // A mixed pick left blank keeps each mark's own note.
    if (isLeaving(ref.current) || (value === null && !typed.trim())) return;
    write(typed);
  };
  return (
    <textarea
      ref={ref}
      className="props-panel__number props-panel__note"
      aria-label="Note"
      rows={3}
      maxLength={MARK_NOTE_MAX}
      defaultValue={value ?? ""}
      placeholder={value === null ? "Mixed" : "Add a note"}
      data-props-note=""
      onFocus={() => {
        editing.current = true;
        entered.current = saved.current;
      }}
      onInput={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (editing.current) save(); }, NOTE_SAVE_PAUSE_MS);
      }}
      onBlur={() => {
        if (!editing.current) return;
        editing.current = false;
        save();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          clearTimeout(timer.current);
          editing.current = false;
          event.currentTarget.value = entered.current;
          write(entered.current);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** One drag shows as it goes and saves once, on the slider's own change event or a release. */
export function SliderRow({
  label,
  word = label,
  value,
  mixed = false,
  min,
  max,
  unit,
  ticks,
  onPreview,
  onCommit,
}: {
  /** Its name to a screen reader, and the word beside it when that needs no more under its heading. */
  label: string;
  word?: string;
  value: number;
  mixed?: boolean;
  min: number;
  max: number;
  unit: string;
  ticks: readonly number[];
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  const ticksId = `props-ticks-${label.replace(/\s+/g, "-")}`;
  const ref = useRef<HTMLInputElement | null>(null);
  const draftRef = useRef<number | null>(null);
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  });
  const commit = useCallback(() => {
    const next = draftRef.current;
    if (next === null) return;
    draftRef.current = null;
    commitRef.current(next);
    setDraft(null);
  }, []);
  useEffect(() => {
    const input = ref.current;
    input?.addEventListener("change", commit);
    return () => input?.removeEventListener("change", commit);
  }, [commit]);
  return (
    <div className="props-panel__slider-row">
      <span className="props-panel__row-label">{word}</span>
      <input
        ref={ref}
        type="range"
        min={min}
        max={max}
        step={1}
        value={shown}
        aria-label={label}
        list={ticksId}
        onChange={(event) => {
          const next = Number(event.target.value);
          draftRef.current = next;
          setDraft(next);
          onPreview(next);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <datalist id={ticksId}>{ticks.map((tick) => <option key={tick} value={tick} />)}</datalist>
      <span className="props-panel__value" data-props-value={label}>{mixed && draft === null ? "Mixed" : `${Math.round(shown)}${unit}`}</span>
    </div>
  );
}
