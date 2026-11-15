"use client";

import { useEffect, useRef, useState } from "react";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isAppleKeyboard,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
  keycapText,
  type ShortcutRow,
} from "./keyboard-shortcuts";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

function Keys({ keys, apple }: { keys: string[]; apple: boolean }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key) => (
        <kbd
          key={key}
          className="min-w-6 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-1.5 py-0.5 text-center font-sans text-[11px] text-[var(--text-primary)]"
        >
          {keycapText(key, apple)}
        </kbd>
      ))}
    </span>
  );
}

function Row({ row, apple }: { row: ShortcutRow; apple: boolean }) {
  return (
    <li className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[13px] text-[var(--text-secondary)]">{row.label}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        <Keys keys={row.keys} apple={apple} />
        {row.orKeys ? (
          <>
            or
            <Keys keys={row.orKeys} apple={apple} />
          </>
        ) : null}
      </span>
    </li>
  );
}

/**
 * The keyboard shortcuts list, as in Survey: "?" or ⌘/Ctrl + / opens and
 * closes it (not while typing), as does the open event. Esc, the close button
 * or a click outside closes it.
 */
export function KeyboardShortcutsSheet() {
  const [open, setOpen] = useState(false);
  const openRef = useRef(open);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    openRef.current = open;
    if (open) closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (openRef.current && event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (!isKeyboardShortcutsKey(event)) return;
      if (!openRef.current && shouldIgnoreViewerHotkeyTarget(event.target)) return;
      event.preventDefault();
      if (event.repeat) return;
      setOpen((current) => !current);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_KEYBOARD_SHORTCUTS_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_KEYBOARD_SHORTCUTS_EVENT, onOpen);
    };
  }, []);

  if (!open) return null;
  const apple = isAppleKeyboard();
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keyboard-shortcuts-title"
        data-testid="keyboard-shortcuts-sheet"
        className="flex max-h-[min(640px,90vh)] w-full max-w-[560px] flex-col rounded-lg border border-[var(--border-2)] bg-[var(--bg-elev-2)] shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-2)] px-4 py-3">
          <h2 id="keyboard-shortcuts-title" className="text-sm font-semibold text-[var(--text-primary)]">
            Keyboard shortcuts
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M6 6L18 18M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-2">
          {keyboardShortcutSections().map((section) => (
            <section key={section.title} className="py-2">
              <h3 className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {section.title}
              </h3>
              <ul className="divide-y divide-[var(--border-1)]">
                {section.rows.map((row) => (
                  <Row key={row.label} row={row} apple={apple} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
