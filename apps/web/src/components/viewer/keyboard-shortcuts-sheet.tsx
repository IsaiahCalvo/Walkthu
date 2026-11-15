"use client";

import { useEffect, useRef, useState } from "react";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  isAppleKeyboard,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
  keycapText,
  toolLabel,
  type ShortcutRow,
} from "./keyboard-shortcuts";
import {
  TOOL_KEYS_EVENT,
  assignToolKey,
  clearToolKey,
  isDefaultToolKey,
  resetToolKey,
} from "./tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import type { ToolId } from "./viewer-toolbar";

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

/** A tool row: click its key, then press a new one (Survey's remapping). */
function ToolRow({
  row,
  tool,
  listening,
  onListen,
  onError,
}: {
  row: ShortcutRow;
  tool: ToolId;
  listening: boolean;
  onListen: (tool: ToolId | null) => void;
  onError: (message: string) => void;
}) {
  const key = row.keys[0] ?? null;
  return (
    <li className="flex items-center justify-between gap-4 py-1">
      <span className="text-[13px] text-[var(--text-secondary)]">{row.label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        {!isDefaultToolKey(tool) ? (
          <button
            type="button"
            aria-label={`Reset the key for ${row.label}`}
            onClick={() => onError(resetToolKey(tool, toolLabel) ?? "")}
            className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
          >
            Reset
          </button>
        ) : null}
        <button
          type="button"
          aria-label={`Key for ${row.label}`}
          aria-pressed={listening}
          title="Click, then press a letter or number. Backspace removes the key."
          onClick={() => {
            onError("");
            onListen(listening ? null : tool);
          }}
          onBlur={() => {
            if (listening) onListen(null);
          }}
          onKeyDown={(event) => {
            if (!listening) return;
            // Keeps the key from also switching tools or closing the list.
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Escape") {
              onListen(null);
              return;
            }
            if (event.key === "Backspace" || event.key === "Delete") {
              clearToolKey(tool);
              onListen(null);
              return;
            }
            if (event.altKey || event.ctrlKey || event.metaKey) {
              onError("Tool keys are one letter or number, with no Ctrl or ⌘.");
              return;
            }
            if (event.key.length !== 1) return;
            const error = assignToolKey(tool, event.key, toolLabel);
            onError(error ?? "");
            if (!error) onListen(null);
          }}
          className={`min-w-14 rounded border px-1.5 py-0.5 text-center text-[11px] ${
            listening
              ? "border-[var(--accent)] text-[var(--text-primary)]"
              : "border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[var(--text-primary)] hover:border-[var(--text-muted)]"
          }`}
        >
          {listening ? "Press a key" : key ?? <span className="text-[var(--text-muted)]">Add key</span>}
        </button>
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
  const [listeningTool, setListeningTool] = useState<ToolId | null>(null);
  const [keyError, setKeyError] = useState("");
  const [, setKeysVersion] = useState(0);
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
    const onKeysChanged = () => setKeysVersion((version) => version + 1);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_KEYBOARD_SHORTCUTS_EVENT, onOpen);
    window.addEventListener(TOOL_KEYS_EVENT, onKeysChanged);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_KEYBOARD_SHORTCUTS_EVENT, onOpen);
      window.removeEventListener(TOOL_KEYS_EVENT, onKeysChanged);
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
              {section.title === "Tools" ? (
                <p className="pb-1 text-[12px] text-[var(--text-muted)]">
                  Click a key to change it.
                </p>
              ) : null}
              <ul className="divide-y divide-[var(--border-1)]">
                {section.rows.map((row) =>
                  row.tool ? (
                    <ToolRow
                      key={row.tool}
                      row={row}
                      tool={row.tool}
                      listening={listeningTool === row.tool}
                      onListen={setListeningTool}
                      onError={setKeyError}
                    />
                  ) : (
                    <Row key={row.label} row={row} apple={apple} />
                  ),
                )}
              </ul>
              {section.title === "Tools" && keyError ? (
                <p role="alert" className="pt-1 text-[12px] text-[var(--danger,#f87171)]">
                  {keyError}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
