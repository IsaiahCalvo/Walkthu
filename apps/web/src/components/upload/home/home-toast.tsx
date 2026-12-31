"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StackedToast } from "@/components/toast-stack";
import { TOAST, TOAST_ACTION, TOAST_ERROR, TOAST_WARN } from "@/components/toast-look";
import { MOTION_MS, TOAST_DURATION_MS } from "@/lib/motion";
import { showToast as showOnAnyScreen } from "@/vendor/survey-viewer/src/utils/toast.js";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

export type HomeToastInput = {
  text: string;
  kind?: "ok" | "warn" | "error";
  /** An Undo link on the toast; it runs once and closes the toast. */
  undo?: () => void;
  /** The Undo is for several things at once: it stays a second longer. */
  many?: boolean;
  /** One link of your own (Retry, See plans); it runs once and closes the toast. */
  action?: { label: string; onClick: () => void };
  /** Stays this long instead of its kind's time; 0 stays until it is replaced or clicked. */
  duration?: number;
  /** One job, one toast: a new toast with the same key takes the last one's place. */
  replaces?: string;
};

/** An Undo stays 5s for one thing and 6s for several (Survey's useUndoToast). */
export const HOME_UNDO_TOAST_MS = 5000;
export const HOME_UNDO_MANY_TOAST_MS = 6000;

/** How long a toast stays, as Survey's: news 3s, trouble or a caution 9s,
 * an Undo its own time (never less than its kind's). */
export function homeToastMs({ kind = "ok", undo, many, duration }: Omit<HomeToastInput, "text">): number {
  if (duration !== undefined) return duration;
  const own = kind === "error" ? TOAST_DURATION_MS.error : kind === "warn" ? TOAST_DURATION_MS.warning : TOAST_DURATION_MS.info;
  return undo ? Math.max(own, many ? HOME_UNDO_MANY_TOAST_MS : HOME_UNDO_TOAST_MS) : own;
}

/** At most this many toasts at once; the oldest without an Undo goes first. */
export const HOME_TOAST_MAX = 3;

type Entry = HomeToastInput & { id: number; closing: boolean };

export type HomeToast = { show: (toast: HomeToastInput) => void; hide: () => void; node: ReactNode };

/** Which toasts to close so no more than `max` stay open: the oldest without
 * an Undo first, so a newer note never takes an Undo away while room is left. */
export function toastsToClose(
  entries: readonly { id: number; undo?: unknown; closing?: boolean }[],
  max = HOME_TOAST_MAX,
): number[] {
  const open = entries.filter((entry) => !entry.closing);
  let extra = open.length - max;
  if (extra <= 0) return [];
  const order = [...open.filter((entry) => !entry.undo), ...open.filter((entry) => entry.undo)];
  const ids: number[] = [];
  for (const entry of order) {
    if (extra <= 0) break;
    ids.push(entry.id);
    extra -= 1;
  }
  return ids;
}

const HomeToastContext = createContext<HomeToast | null>(null);

/**
 * Home's toasts, Survey's (KAL-809) at the bottom centre: what a bulk action
 * did ("Moved 3 documents to Archive"), with Undo where it can be undone, or
 * why a tapped action can't run. Toasts stack (components/toast-stack.tsx),
 * so a newer one never hides an earlier Undo, and a toast waits while the
 * pointer or keyboard focus rests on it. A click on a toast closes it, as in
 * Survey; one that carries an Undo stays, so a stray click never loses it.
 *
 * Under a `HomeToastProvider` every part shares the provider's one stack
 * (its `node` is then null); without one a hook keeps its own.
 */
export function useHomeToast(): HomeToast {
  const shared = useContext(HomeToastContext);
  const own = useHomeToastStack(shared === null);
  return shared ?? own;
}

/** One stack of toasts for a whole Home page. Inside another it shares that one. */
export function HomeToastProvider({ children }: { children: ReactNode }) {
  const outer = useContext(HomeToastContext);
  const toast = useHomeToastStack(outer === null);
  const own = useMemo<HomeToast>(() => ({ show: toast.show, hide: toast.hide, node: null }), [toast.show, toast.hide]);
  const value = outer ?? own;
  return (
    <HomeToastContext.Provider value={value}>
      {children}
      {toast.node}
    </HomeToastContext.Provider>
  );
}

/**
 * What a job of Home has to say once Home itself was taken down: a walk that
 * opens takes its place, and the second of three dropped files could fail
 * with no word. The app's own toasts say it over the walk.
 */
function sayWithoutHome({ text, kind = "ok", undo, action, replaces, many, duration }: HomeToastInput) {
  showOnAnyScreen(text, kind === "ok" ? "info" : kind, {
    action: undo ? { label: "Undo", onClick: undo, id: text } : action && { ...action, id: text },
    duration: homeToastMs({ kind, undo, many, duration }),
    id: replaces,
  });
}

function useHomeToastStack(active: boolean): HomeToast {
  const [entries, setEntries] = useState<Entry[]>([]);
  const seq = useRef(0);
  const up = useRef(true);
  const shown = useRef(entries);
  useEffect(() => {
    shown.current = entries;
  }, [entries]);
  useEffect(() => {
    up.current = true;
    return () => {
      up.current = false;
      // Trouble said just before a walk opened stays to be read. An Undo goes
      // with the list it belongs to.
      for (const entry of shown.current) {
        if (!entry.closing && !entry.undo && (entry.kind === "error" || entry.kind === "warn")) sayWithoutHome(entry);
      }
    };
  }, []);
  const show = useCallback((next: HomeToastInput) => {
    if (!up.current) {
      sayWithoutHome(next);
      return;
    }
    seq.current += 1;
    const id = seq.current;
    // At once, not when it is drawn: a walk that opens right after can take
    // Home down before that.
    shown.current = [...shown.current, { ...next, id, closing: false }];
    setEntries((prev) => {
      // The same words are never on screen twice (Survey's toastQueue.js).
      // With a link, they may stand for another file, so both stay.
      if (!next.replaces && !next.undo && !next.action
        && prev.some((each) => !each.closing && !each.undo && !each.action && each.text === next.text)) return prev;
      const entry = { ...next, id, closing: false };
      const same = next.replaces ? prev.findIndex((each) => !each.closing && each.replaces === next.replaces) : -1;
      const list = same < 0 ? [...prev, entry] : prev.map((each, at) => (at === same ? entry : each));
      const close = new Set(toastsToClose(list));
      return close.size ? list.map((entry) => (close.has(entry.id) ? { ...entry, closing: true } : entry)) : list;
    });
  }, []);
  const hide = useCallback(() => setEntries((prev) => prev.map((entry) => ({ ...entry, closing: true }))), []);
  const close = useCallback((id: number) => {
    setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, closing: true } : entry)));
  }, []);
  const drop = useCallback((id: number) => setEntries((prev) => prev.filter((entry) => entry.id !== id)), []);

  const node = active
    ? entries.map((entry) => <HomeToastRow key={entry.id} entry={entry} onClose={close} onGone={drop} />)
    : null;
  return { show, hide, node };
}

function HomeToastRow({
  entry,
  onClose,
  onGone,
}: {
  entry: Entry;
  onClose: (id: number) => void;
  onGone: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const left = useRef(homeToastMs(entry));
  const hover = useRef(false);
  const focus = useRef(false);
  const acted = useRef(false);
  const sync = () => setPaused(hover.current || focus.current);

  // Counts down only while nothing rests on it; a pause keeps the time left.
  useEffect(() => {
    if (entry.closing || paused || entry.duration === 0) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onClose(entry.id), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [entry.closing, entry.duration, entry.id, onClose, paused]);

  // Gone from the list once its exit has played.
  useEffect(() => {
    if (!entry.closing) return;
    return afterExit(() => onGone(entry.id), MOTION_MS.toastExit);
  }, [entry.closing, entry.id, onGone]);

  const link = entry.undo ? { label: "Undo", onClick: entry.undo } : entry.action;
  const clickCloses = !entry.undo;
  return (
    <StackedToast show={!entry.closing} undo={Boolean(entry.undo)}>
      <div
        role={entry.kind === "error" ? "alert" : "status"}
        data-testid="home-toast"
        data-kind={entry.kind ?? "ok"}
        data-paused={paused ? "true" : undefined}
        data-tip={clickCloses && !entry.closing ? "Dismiss" : undefined}
        data-tip-side="above"
        className={`${entry.kind === "error" ? TOAST_ERROR : entry.kind === "warn" ? TOAST_WARN : TOAST} ${clickCloses ? "cursor-pointer" : ""}`}
        onClick={clickCloses ? () => onClose(entry.id) : undefined}
        onPointerEnter={() => { hover.current = true; sync(); }}
        onPointerLeave={() => { hover.current = false; sync(); }}
        onFocus={() => { focus.current = true; sync(); }}
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          focus.current = false;
          sync();
        }}
      >
        {entry.kind === "warn" ? (
          <span className="-mr-2 inline-flex flex-none text-[var(--warn)]" aria-hidden="true">
            <WarningGlyph />
          </span>
        ) : null}
        <span className="min-w-0">{entry.text}</span>
        {link ? (
          <button
            type="button"
            className={TOAST_ACTION}
            disabled={entry.closing || undefined}
            onClick={(event) => {
              event.stopPropagation();
              // Once only: a second click (or one on a toast already
              // leaving) must not undo twice (KAL-931 D10).
              if (entry.closing || acted.current) return;
              acted.current = true;
              onClose(entry.id);
              link.onClick();
            }}
          >
            {link.label}
          </button>
        ) : null}
      </div>
    </StackedToast>
  );
}

/** Survey's warningTriangle. */
function WarningGlyph() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <path d="M12 9V13M12 17H12.01" />
    </svg>
  );
}
