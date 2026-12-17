"use client";

import { useEffect, useRef, useState } from "react";
import { DIALOG_CARD, DIALOG_CLOSE, DIALOG_HEAD, DIALOG_TITLE } from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { CloseIcon } from "@/components/ui/action-icons";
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
import { useScrollEdges } from "./scroll-more-hint";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { ToolId } from "./viewer-toolbar";

function Keys({ keys, apple }: { keys: string[]; apple: boolean }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key) => (
        <kbd
          key={key}
          className="min-w-6 rounded-[4px] border border-[var(--rule-strong)] bg-[var(--bg-elev-2)] px-1.5 py-0.5 text-center font-sans text-[11px] text-[var(--text-primary)]"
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
          // While it listens, Escape only stops listening (not the list).
          data-own-escape={listening ? "" : undefined}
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
              : "border-[var(--border-2)] bg-[var(--bg-elev-2)] text-[var(--text-primary)] hover:border-[var(--text-muted)]"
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
export function KeyboardShortcutsSheet({
  openEvent = OPEN_KEYBOARD_SHORTCUTS_EVENT,
  hotkey = true,
  initialOpen = false,
}: {
  /** The window event that opens it (Home's account menu has its own). */
  openEvent?: string;
  /** "?" and ⌘/Ctrl + / toggle it; off for Home's copy, which only the
   * account menu opens, so the viewer's copy never doubles up with it. */
  hotkey?: boolean;
  /** Open as it mounts (Home loads it on the first ask). */
  initialOpen?: boolean;
} = {}) {
  const [open, setOpen] = useState(initialOpen);
  const [listeningTool, setListeningTool] = useState<ToolId | null>(null);
  const [keyError, setKeyError] = useState("");
  const [, setKeysVersion] = useState(0);
  // Nightly "suite-match": list Survey's fit keys, which work then.
  const suiteMatch = useWebFeatureOn("suite-match");
  const openRef = useRef(open);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const edges = useScrollEdges(listRef, open);
  useEffect(() => {
    openRef.current = open;
    if (open) closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!hotkey || !isKeyboardShortcutsKey(event)) return;
      if (!openRef.current && shouldIgnoreViewerHotkeyTarget(event.target)) return;
      event.preventDefault();
      if (event.repeat) return;
      setOpen((current) => !current);
    };
    const onOpen = () => setOpen(true);
    const onKeysChanged = () => setKeysVersion((version) => version + 1);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(openEvent, onOpen);
    window.addEventListener(TOOL_KEYS_EVENT, onKeysChanged);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(openEvent, onOpen);
      window.removeEventListener(TOOL_KEYS_EVENT, onKeysChanged);
    };
  }, [openEvent, hotkey]);

  if (!open) return null;
  const apple = isAppleKeyboard();
  return (
    <DialogScrim
      // Escape closes it as the topmost layer (DialogScrim, R5).
      onClose={() => setOpen(false)}
      className="z-[200] py-4"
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
        className={`${DIALOG_CARD} flex max-h-[min(640px,90vh)] max-w-[560px] flex-col`}
      >
        <div className={`${DIALOG_HEAD} items-center border-b border-[var(--rule)]`}>
          <h2 id="keyboard-shortcuts-title" className={DIALOG_TITLE}>
            Keyboard shortcuts
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className={DIALOG_CLOSE}
          >
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          data-testid="keyboard-shortcuts-more-above"
          data-shown={edges.above ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 top-0 z-[1] h-6 bg-gradient-to-b from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.above ? "opacity-100" : "opacity-0"}`}
        />
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-[18px] py-2">
          {keyboardShortcutSections({ fitKeys: suiteMatch }).map((section) => (
            <section key={section.title} className="py-2">
              <h3 className="pb-1 text-[13px] font-semibold text-[var(--ink)]">
                {section.title}
              </h3>
              {section.title === "Tools" ? (
                <p className="pb-1 text-[12px] text-[var(--text-muted)]">
                  Click a key to change it.
                </p>
              ) : null}
              <ul className="divide-y divide-[var(--rule)]">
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
                <p role="alert" className="pt-1 text-[12px] text-[var(--danger-text)]">
                  {keyError}
                </p>
              ) : null}
            </section>
          ))}
        </div>
        <div
          aria-hidden="true"
          data-testid="keyboard-shortcuts-more-below"
          data-shown={edges.below ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-10 bg-gradient-to-t from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.below ? "opacity-100" : "opacity-0"}`}
        />
        </div>
      </div>
    </DialogScrim>
  );
}
