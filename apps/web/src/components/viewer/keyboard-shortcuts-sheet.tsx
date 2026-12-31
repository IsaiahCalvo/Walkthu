"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DIALOG_CARD, buttonClass } from "../dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  OPEN_KEYBOARD_SHORTCUTS_EVENT,
  assignShortcut,
  isAppleKeyboard,
  isKeyboardShortcutsKey,
  keyboardShortcutSections,
  keycapText,
  resetShortcut,
  rowKeys,
  shortcutSlots,
  slotCanChange,
  slotChanged,
  slotChord,
  type ShortcutRow,
  type ShortcutSlot,
} from "./keyboard-shortcuts";
import { chordKeycaps, eventChord, useShortcutsVersion } from "./shortcut-remap";
import { TOOL_KEYS_EVENT } from "./tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useScrollEdges } from "./scroll-more-hint";
import { useWebFeatureOn } from "@/lib/use-web-feature";

/** The card takes focus, not its Close button, so no ring shows on open. */
const focusCard = (card: HTMLDivElement | null) => card?.focus({ preventScroll: true });

const LISTENING = "Press keys…";

/** One key of a row. A key the app owns is plain words in the key's slot; any
 * other is a box: click it or press Enter on it, then press the new keys (Survey's fields). */
function KeyBox({
  slot,
  label,
  keys,
  onError,
}: {
  slot: ShortcutSlot;
  label: string;
  /** The keycaps of a key that can't change (an arrow, Page Up). */
  keys: string[];
  onError: (message: string) => void;
}) {
  const apple = isAppleKeyboard();
  const [listening, setListening] = useState(false);
  const words = (list: string[]) => list.map((key) => keycapText(key, apple)).join(" + ");
  if (!slotCanChange(slot)) {
    return (
      <kbd className="inline-block h-[26px] min-w-[44px] px-2 text-center font-sans text-[12px] leading-6 text-[var(--text-muted)]">
        {words(keys)}
      </kbd>
    );
  }
  const chord = slotChord(slot);
  const listen = () => {
    setListening(true);
    onError("");
  };
  const shown = listening ? LISTENING : chord ? words(chordKeycaps(chord)) : "Add key";
  return (
    <>
      <input
        type="text"
        readOnly
        aria-label={`Shortcut for ${label}`}
        value={shown}
        // As wide as its keys where field-sizing is missing (Safari, iOS).
        size={Math.max(3, shown.length)}
        // While it listens, Escape only stops listening (not the list).
        data-own-escape={listening ? "" : undefined}
        data-empty={!listening && !chord ? "" : undefined}
        // A press or Enter starts the change. Tab only passes through (as Survey).
        onClick={listen}
        onBlur={() => setListening(false)}
        onKeyDown={(event) => {
          if (event.key === "Tab") return;
          if (!listening) {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) listen();
            return;
          }
          // Keeps the key from also switching tools or closing the list.
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          // Done with the field: focus stays in the window, as in Survey, so the
          // next key never reaches the page behind it.
          const card = event.currentTarget.closest<HTMLDivElement>('[role="dialog"]');
          if (event.key === "Escape") {
            focusCard(card);
            return;
          }
          const pressed = eventChord(event.nativeEvent);
          if (!pressed) return;
          const error = assignShortcut(slot, pressed);
          onError(error ?? "");
          if (!error) focusCard(card);
        }}
        className="shortcut-key-field"
      />
      {slotChanged(slot) ? (
        <button
          type="button"
          aria-label={`Reset shortcut for ${label}`}
          onClick={() => onError(resetShortcut(slot) ?? "")}
          className={buttonClass("word")}
        >
          Reset
        </button>
      ) : null}
    </>
  );
}

/** Survey's row: 40px, 13px words, the keys at the right. */
function Row({ row, onError }: { row: ShortcutRow; onError: (message: string) => void }) {
  const caps = rowKeys(row);
  return (
    <li className="flex min-h-10 items-center justify-between gap-3 px-0.5 py-1">
      <span className="select-none text-[13px] text-[var(--text-secondary)]">{row.label}</span>
      <span className="flex flex-wrap items-center justify-end gap-1">
        {shortcutSlots(row).map((slot, index) => (
          <Fragment key={slot.tool ?? slot.chord}>
            {index > 0 ? <span className="select-none text-[12px] text-[var(--text-muted)]">or</span> : null}
            <KeyBox slot={slot} label={row.label} keys={caps[index] ?? []} onError={onError} />
          </Fragment>
        ))}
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
  const [keyError, setKeyError] = useState("");
  const [, setKeysVersion] = useState(0);
  useShortcutsVersion();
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
        <div className="flex items-center justify-between px-[clamp(14px,4vw,24px)] pb-4 pt-[clamp(14px,4vw,24px)]">
          <h2 id="keyboard-shortcuts-title" className="select-none text-[18px] font-bold leading-[normal] tracking-[-0.03em] text-[var(--ink)]">
            Keyboard shortcuts
          </h2>
          <DialogCloseButton onClick={() => setOpen(false)} touchTarget />
        </div>
        {/* Above the rows, not among them: the reason a key was refused shows
            wherever the list is scrolled to, and nothing moves to make room. */}
        <p
          role={keyError ? "alert" : undefined}
          className={`px-[clamp(14px,4vw,24px)] pb-4 text-[13px] leading-[normal] ${keyError ? "text-[var(--danger-text)]" : "select-none text-[var(--text-muted)]"}`}
        >
          {keyError || "To change a shortcut, click it or press Enter on it, then press the new keys."}
        </p>
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          data-testid="keyboard-shortcuts-more-above"
          data-shown={edges.above ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 top-0 z-[1] h-6 bg-gradient-to-b from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.above ? "opacity-100" : "opacity-0"}`}
        />
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-[clamp(14px,4vw,24px)] pb-[clamp(14px,4vw,24px)]">
          <div className="flex flex-col gap-5">
          {keyboardShortcutSections({ fitKeys: suiteMatch }).map((section) => (
            <section key={section.title}>
              <h3 className="mb-2.5 select-none text-[11px] font-semibold leading-[normal] text-[var(--text-secondary)]">
                {section.title}
              </h3>
              <ul className="divide-y divide-[var(--rule)]">
                {section.rows.map((row) => (
                  <Row key={`${row.label} ${row.keys.join(" ")}`} row={row} onError={setKeyError} />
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
