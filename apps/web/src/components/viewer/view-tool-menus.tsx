"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PAPER_NONE,
  PAPER_OVERLAY_GROUPS,
  paperSwatchStyle,
  usePaperOverlay,
} from "./paper-overlays";
import { THIN_LINE_LEVELS, useThinLines } from "./thin-lines";
import { viewToolWord } from "./view-card-layout";
import { STRIP_CELL } from "./view-tool-buttons";
import "./paper-overlays.css";
import "./thin-lines.css";

// Nightly "suite-match": Survey's Paper and Thin PDF lines buttons for the
// View card (Survey: PaperOverlayMenu.jsx and ThinLinesMenu.jsx). Each opens
// a small card beside the View card, as the Page grid button's menu does.

/** Open and close a tool's card: a press outside closes it, and Escape
 * closes the card first, then the View card. */
function useToolCard() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);
  return { open, setOpen, rootRef };
}

const CARD =
  "absolute bottom-0 right-full z-[90] mr-3 rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-1 shadow-[var(--shadow-popover)]";

function ToolButton({
  name,
  tip,
  on,
  open,
  calm,
  testId,
  onClick,
  children,
}: {
  name: string;
  tip: string;
  on: boolean;
  open: boolean;
  calm: boolean;
  testId: string;
  onClick: () => void;
  children: ReactNode;
}) {
  if (calm) {
    return (
      <button
        type="button"
        data-testid={testId}
        data-strip-item
        aria-label={tip}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip={open ? undefined : tip}
        data-tip-side="above"
        data-on={on || open ? "true" : undefined}
        onClick={onClick}
        className="view-card-calm__tool"
      >
        {children}
        <span className="view-card-calm__word">{viewToolWord(name, true)}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      data-testid={testId}
      data-strip-item
      aria-label={tip}
      aria-haspopup="dialog"
      aria-expanded={open}
      title={tip}
      data-tip-side="above"
      onClick={onClick}
      className={`${STRIP_CELL} ${on ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
    >
      {children}
    </button>
  );
}

/** Survey's PaperOverlayGlyph: a page with ruled lines. */
function PaperGlyph({ calm }: { calm: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={calm ? undefined : "h-[18px] w-[18px]"} fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M5 8.5h14M5 12.5h14M5 16.5h14M9 3v18" />
    </svg>
  );
}

/** Survey's ThinLinesGlyph: a hairline, then two bars, each heavier. */
function ThinLinesGlyph({ calm }: { calm: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={calm ? undefined : "h-[18px] w-[18px]"} fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 5.5h16" strokeLinecap="round" />
      <rect x="4" y="10" width="16" height="2.5" rx="1.25" />
      <rect x="4" y="16" width="16" height="4" rx="2" fill="currentColor" />
    </svg>
  );
}

export function PaperButton({ calm = false }: { calm?: boolean }) {
  const [value, pick] = usePaperOverlay();
  const { open, setOpen, rootRef } = useToolCard();
  return (
    <div ref={rootRef} className={calm ? "view-card-calm__cell-wrap relative flex" : "relative flex justify-center"}>
      {open ? (
        <div role="dialog" aria-label="Paper" data-paper-overlay-menu="" className={`${CARD} paper-overlay-card`}>
          <div className="px-2 pb-1 pt-1 text-[12px] font-semibold text-[var(--text-primary)]">Paper</div>
          <div className="paper-overlay-card__scroll">
            {PAPER_OVERLAY_GROUPS.map((group) => (
              <div key={group.id} role="radiogroup" aria-label={group.label} className="paper-overlay-card__group">
                <div className="paper-overlay-card__group-title">{group.label}</div>
                <div className="paper-overlay-card__tiles">
                  {group.kinds.map((kind) => (
                    <button
                      key={kind.id}
                      type="button"
                      role="radio"
                      aria-checked={value === kind.id}
                      data-paper-kind={kind.id}
                      className="paper-overlay-swatch"
                      onClick={() => pick(kind.id)}
                    >
                      <span aria-hidden="true" className="paper-overlay-swatch__page" style={paperSwatchStyle(kind.id)} />
                      <span className="paper-overlay-swatch__name">{kind.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <ToolButton
        name="Paper"
        tip="Paper"
        on={value !== PAPER_NONE}
        open={open}
        calm={calm}
        testId="paper-overlay-toggle"
        onClick={() => setOpen((next) => !next)}
      >
        <PaperGlyph calm={calm} />
      </ToolButton>
    </div>
  );
}

export function ThinLinesButton({ calm = false }: { calm?: boolean }) {
  const [value, pick] = useThinLines(true);
  const { open, setOpen, rootRef } = useToolCard();
  return (
    <div ref={rootRef} className={calm ? "view-card-calm__cell-wrap relative flex" : "relative flex justify-center"}>
      {open ? (
        <div role="dialog" aria-label="Thin PDF lines" data-thin-lines-menu="" className={`${CARD} w-52`}>
          <div className="px-2 pb-1 pt-1 text-[12px] font-semibold text-[var(--text-primary)]">Thin PDF lines</div>
          <div role="radiogroup" aria-label="Line boost">
            {THIN_LINE_LEVELS.map((level) => {
              const checked = level.id === value;
              return (
                <button
                  key={level.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  data-thin-lines-level={level.id}
                  onClick={() => pick(level.id)}
                  className={`menu-row flex h-9 w-full items-center justify-between rounded px-2 text-left hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] ${checked ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                >
                  <span>{level.label}</span>
                  <span aria-hidden="true" className="w-3 text-[var(--accent)]">
                    {checked ? "✓" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mx-2 mb-1 mt-1.5 text-[11px] leading-[1.4] text-[var(--text-muted)]">
            Makes faint lines easier to see. Only on your screen.
          </p>
        </div>
      ) : null}
      <ToolButton
        name="Thin lines"
        tip="Thin PDF lines"
        on={value !== "off"}
        open={open}
        calm={calm}
        testId="thin-lines-toggle"
        onClick={() => setOpen((next) => !next)}
      >
        <ThinLinesGlyph calm={calm} />
      </ToolButton>
    </div>
  );
}
