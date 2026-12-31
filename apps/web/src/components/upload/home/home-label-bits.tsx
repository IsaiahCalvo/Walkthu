"use client";

import { useState, type MouseEvent } from "react";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import { allLabels, hasLabel, limitLabelInput, parseLabelInput, type LabelsByDoc } from "./home-labels";
import { HomePopover, type AnchorRect } from "./home-popover";

/** The 12px tag glyph Survey puts before "Add label" and on each rail label. */
export function LabelGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
    </svg>
  );
}

/** One label as a chip. The words have a box of their own, so a long one ends
 * in "…". */
export function LabelChip({ label }: { label: string }) {
  return (
    <span className="home-tag-chip">
      <span className="home-tag-chip__text">{label}</span>
    </span>
  );
}

/**
 * A row's Labels cell (Survey's TagCell): up to two chips (one in the
 * compact list), then "+N"; "Add label" when it has none, shown on a mouse
 * only while the row is hovered or picked. Pressing it opens the popover.
 */
export function LabelCell({
  labels,
  compact = false,
  onOpen,
}: {
  labels: readonly string[];
  compact?: boolean;
  onOpen: (rect: AnchorRect, opener: HTMLElement) => void;
}) {
  const shown = labels.slice(0, compact ? 1 : 2);
  const more = labels.length - shown.length;
  return (
    <button
      type="button"
      data-plain-states=""
      className={`home-tag-cell${labels.length ? "" : " is-empty"}`}
      data-home-tag-cell=""
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        onOpen(event.currentTarget.getBoundingClientRect(), event.currentTarget);
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      aria-label={labels.length ? `Labels: ${labels.join(", ")}. Edit labels` : "Add label"}
    >
      {labels.length ? (
        <>
          {shown.map((label) => <LabelChip key={label} label={label} />)}
          {more > 0 ? <span className="home-tag-chip is-more">+{more}</span> : null}
        </>
      ) : (
        <>
          <LabelGlyph />
          Add label
        </>
      )}
    </button>
  );
}

/**
 * Survey's Add label popover: the document's name (or "N documents"), a
 * field ("Separate labels with commas") with a + button, then every label
 * you have as a chip you press to put on or take off all of them. It stays
 * open after each change, so several can be added.
 */
export function LabelPopover({
  anchor,
  opener,
  docs,
  labelsByDoc,
  onAdd,
  onRemove,
  onClose,
  leaving = false,
}: {
  /** Closed and fading out (KAL-907 round 5). */
  leaving?: boolean;
  anchor: AnchorRect;
  opener?: HTMLElement | null;
  docs: ReadonlyArray<{ id: string; name: string }>;
  labelsByDoc: LabelsByDoc;
  onAdd: (ids: string[], labels: string[]) => void;
  onRemove: (ids: string[], label: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const ids = docs.map((doc) => doc.id);
  // A label taken off its last document stays until the popover closes, so
  // a mistaken press can be put right with a second one.
  const [kept, setKept] = useState<string[]>(() => allLabels(labelsByDoc));
  const fresh = allLabels(labelsByDoc);
  const missing = fresh.filter((label) => !hasLabel(kept, label));
  if (missing.length) setKept([...kept, ...missing]);
  const known = [...kept, ...missing].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
  const onAll = (label: string) => ids.length > 0 && ids.every((id) => hasLabel(labelsByDoc.get(id), label));
  const submit = () => {
    // A label you already have keeps its own spelling: typing "electrical"
    // puts "Electrical" on, never a second one beside it.
    const labels = parseLabelInput(text).map((label) => known.find((name) => name.toLowerCase() === label.toLowerCase()) ?? label);
    if (!labels.length) return;
    onAdd(ids, labels);
    setText("");
  };
  const title = docs.length === 1 ? docs[0].name : `${docs.length} documents`;
  return (
    <HomePopover leaving={leaving} anchor={anchor} opener={opener} label={`Labels for ${title}`} onClose={onClose} testId="home-label-popover" initialFocus="input">
      <div className="home-tag-popover__title">{title}</div>
      <form
        className="home-tag-popover__field"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(limitLabelInput(event.target.value))}
          placeholder="Separate labels with commas"
          aria-label="New labels"
          maxLength={400}
        />
        <button
          type="submit"
          aria-label="Add labels"
          disabled={!parseLabelInput(text).length}
          className="touch-hit relative inline-grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-[6px] text-[var(--text-3)] hover:text-[var(--text-1)] disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] [&_svg]:h-[14px] [&_svg]:w-[14px] phone:h-11 phone:w-11"
        >
          {ACTION_ICONS.add}
        </button>
      </form>
      {known.length ? (
        <div className="home-tag-popover__chips" role="group" aria-label="Your labels">
          {known.map((label) => {
            const on = onAll(label);
            return (
              <button
                key={label}
                type="button"
                data-plain-states=""
                aria-pressed={on}
                className={`home-tag-chip is-toggle${on ? " is-on" : ""}`}
                onClick={() => (on ? onRemove(ids, label) : onAdd(ids, [label]))}
              >
                <span className="home-tag-chip__text">{label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="home-tag-popover__empty">Labels you add show here, ready to reuse.</div>
      )}
    </HomePopover>
  );
}
