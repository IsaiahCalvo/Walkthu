"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { DIALOG_CARD, buttonClass } from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { canFullScreen } from "./full-screen";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  chordText,
  isAppleKeyboard,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
  toolLabel,
  type ShortcutChord,
  type ShortcutRow,
} from "./keyboard-shortcuts";
import { assignShortcut, canAssignShortcut, eventChord, resetShortcut, shortcutBinding, shortcutUsing, usedBy } from "./shortcut-bindings";
import {
  TOOL_KEYS_EVENT,
  assignToolKey,
  clearToolKey,
  isDefaultToolKey,
  resetToolKey,
} from "./tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useIsDeviceFile } from "./viewer-mode";
import { useScrollEdges } from "./scroll-more-hint";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { ToolId } from "./viewer-toolbar";

/** The card takes focus, not its Close button, so no ring shows on open. */
const focusCard = (card: HTMLDivElement | null) => card?.focus({ preventScroll: true });

/** Survey's row: 40px, 13px words, the keys at the right. */
const ROW = "flex min-h-10 items-center justify-between gap-3 px-0.5 py-1";

/**
 * One key box, Survey's: click it, then press the new keys. A key the app or
 * the mouse owns is plain words in the same slot (.shortcut-key-fixed).
 */
function KeyBox({ name, text, listening, onListen, onPress }: {
  name: string;
  /** Null for a tool with no key. */
  text: string | null;
  listening: boolean;
  onListen: (listen: boolean) => void;
  /** The new keys; false keeps listening. */
  onPress: (event: ReactKeyboardEvent) => boolean;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={listening}
      // While it listens, Escape only stops listening (not the list).
      data-own-escape={listening ? "" : undefined}
      onClick={() => onListen(!listening)}
      onBlur={() => {
        if (listening) onListen(false);
      }}
      onKeyDown={(event) => {
        if (!listening) return;
        // Keeps the key from also running its shortcut or closing the list.
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape" || onPress(event)) onListen(false);
      }}
      className="shortcut-key-field"
    >
      {listening ? "Press keys…" : text ?? <span className="text-[var(--text-muted)]">Add key</span>}
    </button>
  );
}

function ResetButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Reset shortcut for ${label}`} onClick={onClick} className={buttonClass("word")}>
      Reset
    </button>
  );
}

type RowProps = {
  row: ShortcutRow;
  apple: boolean;
  /** The box that listens for new keys. */
  listening: string | null;
  onListen: (id: string | null) => void;
  onError: (message: string) => void;
};

function Row({ row, apple, listening, onListen, onError }: RowProps) {
  const listen = (id: string) => (on: boolean) => {
    if (on) onError("");
    onListen(on ? id : null);
  };
  return (
    <li className={ROW}>
      <span className="min-w-0 select-none text-[13px] text-[var(--text-secondary)]">{row.label}</span>
      <span className="flex flex-wrap items-center justify-end gap-1">
        {row.tool ? (
          <ToolKey row={row} tool={row.tool} listening={listening} onListen={listen} onError={onError} />
        ) : row.chords.map((each, index) => (
          <Fragment key={each.id}>
            {index > 0 ? <span className="select-none text-[12px] text-[var(--text-muted)]">or</span> : null}
            {canAssignShortcut(each.chord) ? (
              <ChordKey each={each} label={row.label} apple={apple} listening={listening} onListen={listen} onError={onError} />
            ) : (
              <kbd className="shortcut-key-fixed">{chordText(each.chord, apple)}</kbd>
            )}
          </Fragment>
        ))}
      </span>
    </li>
  );
}

function ChordKey({ each, label, apple, listening, onListen, onError }: {
  each: ShortcutChord;
  label: string;
  apple: boolean;
  listening: string | null;
  onListen: (id: string) => (on: boolean) => void;
  onError: (message: string) => void;
}) {
  const chord = shortcutBinding(each);
  return (
    <>
      <KeyBox
        name={`Shortcut for ${label}: ${chordText(chord, apple)}`}
        text={chordText(chord, apple)}
        listening={listening === each.id}
        onListen={onListen(each.id)}
        onPress={(event) => {
          const pressed = eventChord(event.nativeEvent);
          if (!pressed) return false;
          const error = assignShortcut(each, pressed);
          onError(error ?? "");
          return !error;
        }}
      />
      {chord !== each.chord ? <ResetButton label={label} onClick={() => onError(resetShortcut(each) ?? "")} /> : null}
    </>
  );
}

/** A tool's key is one letter or number; Backspace takes it away. */
function ToolKey({ row, tool, listening, onListen, onError }: {
  row: ShortcutRow;
  tool: ToolId;
  listening: string | null;
  onListen: (id: string) => (on: boolean) => void;
  onError: (message: string) => void;
}) {
  const id = `tool:${tool}`;
  return (
    <>
      <KeyBox
        name={`Shortcut for ${row.label}`}
        text={row.chords[0]?.chord.toUpperCase() ?? null}
        listening={listening === id}
        onListen={onListen(id)}
        onPress={(event) => {
          if (event.key === "Backspace" || event.key === "Delete") {
            clearToolKey(tool);
            onError("");
            return true;
          }
          if (event.altKey || event.ctrlKey || event.metaKey) {
            if (!["Alt", "Control", "Meta", "AltGraph"].includes(event.key)) {
              onError("A tool’s key is one letter or number, with no Ctrl or ⌘.");
            }
            return false;
          }
          if (event.key.length !== 1) return false;
          const key = event.key.toLowerCase();
          const owner = /^[0-9]$/.test(key) ? null : shortcutUsing(key, id);
          const error = owner ? usedBy(owner) : assignToolKey(tool, key, toolLabel);
          onError(error ?? "");
          return !error;
        }}
      />
      {!isDefaultToolKey(tool) ? (
        <ResetButton label={row.label} onClick={() => onError(resetToolKey(tool, toolLabel) ?? "")} />
      ) : null}
    </>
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
  const [listening, setListening] = useState<string | null>(null);
  const deviceFile = useIsDeviceFile();
  const [keyError, setKeyError] = useState("");
  const [, setKeysVersion] = useState(0);
  // Nightly "suite-match": list Survey's fit keys, which work then.
  const suiteMatch = useWebFeatureOn("suite-match");
  const openRef = useRef(open);
  const listRef = useRef<HTMLDivElement | null>(null);
  const edges = useScrollEdges(listRef, open);
  useEffect(() => {
    openRef.current = open;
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
  return createPortal(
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
        ref={focusCard}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="keyboard-shortcuts-title"
        data-testid="keyboard-shortcuts-sheet"
        className={`${DIALOG_CARD} flex max-h-[80vh] max-w-[620px] flex-col outline-none`}
      >
        <div className="flex items-center justify-between px-[clamp(14px,4vw,24px)] pb-6 pt-[clamp(14px,4vw,24px)]">
          <h2 id="keyboard-shortcuts-title" className="select-none text-[18px] font-bold leading-[1.4] tracking-[-0.03em] text-[var(--ink)]">
            Keyboard shortcuts
          </h2>
          <DialogCloseButton onClick={() => setOpen(false)} touchTarget />
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          data-testid="keyboard-shortcuts-more-above"
          data-shown={edges.above ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 top-0 z-[1] h-6 bg-gradient-to-b from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.above ? "opacity-100" : "opacity-0"}`}
        />
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-[clamp(14px,4vw,24px)] pb-[clamp(14px,4vw,24px)]">
          <p className="mb-4 select-none text-[13px] leading-[1.2] text-[var(--text-muted)]">
            To change a shortcut, click it, then press the new keys. Backspace takes a tool’s key away.
          </p>
          {/* Stays in view: the key that was refused may be far down the list. */}
          {keyError ? <p role="alert" className="sticky top-0 z-[3] mb-2 bg-[var(--bg-elev-1)] pb-2 pt-1 text-[13px] text-[var(--danger-text)]">{keyError}</p> : null}
          <div className="flex flex-col gap-5">
          {keyboardShortcutSections({ fitKeys: suiteMatch, fullScreen: canFullScreen(), tabs: !deviceFile }).map((section) => (
            <section key={section.title}>
              <h3 className="mb-2.5 select-none text-[11px] font-semibold leading-[1.2] text-[var(--text-secondary)]">
                {section.title}
              </h3>
              <ul className="divide-y divide-[var(--rule)]">
                {section.rows.map((row) => (
                  <Row
                    key={row.label}
                    row={row}
                    apple={apple}
                    listening={listening}
                    onListen={setListening}
                    onError={setKeyError}
                  />
                ))}
              </ul>
            </section>
          ))}
          </div>
        </div>
        <div
          aria-hidden="true"
          data-testid="keyboard-shortcuts-more-below"
          data-shown={edges.below ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-10 bg-gradient-to-t from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.below ? "opacity-100" : "opacity-0"}`}
        />
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}
