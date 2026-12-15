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
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";
import { MOTION_MS } from "@/lib/motion";

export type HomeToastInput = {
  text: string;
  kind?: "ok" | "error";
  /** An Undo link on the toast; it runs once and closes the toast. */
  undo?: () => void;
};

/** How long a toast stays: longer when it carries an Undo. */
export const HOME_TOAST_MS = 4000;
export const HOME_UNDO_TOAST_MS = 8000;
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
 * pointer or keyboard focus rests on it.
 *
 * Under a `HomeToastProvider` every part shares the provider's one stack
 * (its `node` is then null); without one a hook keeps its own.
 */
export function useHomeToast(): HomeToast {
  const shared = useContext(HomeToastContext);
  const own = useHomeToastStack(shared === null);
  return shared ?? own;
}

/** One stack of toasts for a whole Home page. */
export function HomeToastProvider({ children }: { children: ReactNode }) {
  const toast = useHomeToastStack(true);
  const value = useMemo<HomeToast>(() => ({ show: toast.show, hide: toast.hide, node: null }), [toast.show, toast.hide]);
  return (
    <HomeToastContext.Provider value={value}>
      {children}
      {toast.node}
    </HomeToastContext.Provider>
  );
}

function useHomeToastStack(active: boolean): HomeToast {
  const [entries, setEntries] = useState<Entry[]>([]);
  const seq = useRef(0);
  const show = useCallback((next: HomeToastInput) => {
    seq.current += 1;
    const id = seq.current;
    setEntries((prev) => {
      const list = [...prev, { ...next, id, closing: false }];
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
  const left = useRef(entry.undo ? HOME_UNDO_TOAST_MS : HOME_TOAST_MS);
  const hover = useRef(false);
  const focus = useRef(false);
  const undone = useRef(false);
  const sync = () => setPaused(hover.current || focus.current);

  // Counts down only while nothing rests on it; a pause keeps the time left.
  useEffect(() => {
    if (entry.closing || paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onClose(entry.id), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [entry.closing, entry.id, onClose, paused]);

  // Gone from the list once its exit has played.
  useEffect(() => {
    if (!entry.closing) return;
    const timer = window.setTimeout(() => onGone(entry.id), MOTION_MS.toastExit);
    return () => window.clearTimeout(timer);
  }, [entry.closing, entry.id, onGone]);

  return (
    <StackedToast show={!entry.closing}>
      <div
        role={entry.kind === "error" ? "alert" : "status"}
        data-testid="home-toast"
        data-paused={paused ? "true" : undefined}
        className={entry.kind === "error" ? TOAST_ERROR : TOAST}
        onPointerEnter={() => { hover.current = true; sync(); }}
        onPointerLeave={() => { hover.current = false; sync(); }}
        onFocus={() => { focus.current = true; sync(); }}
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          focus.current = false;
          sync();
        }}
      >
        <span className="min-w-0">{entry.text}</span>
        {entry.undo ? (
          <button
            type="button"
            className={TOAST_ACTION}
            disabled={entry.closing || undefined}
            onClick={() => {
              // Once only: a second click (or one on a toast already
              // leaving) must not undo twice (KAL-931 D10).
              if (entry.closing || undone.current) return;
              undone.current = true;
              const undo = entry.undo;
              onClose(entry.id);
              undo?.();
            }}
          >
            Undo
          </button>
        ) : null}
      </div>
    </StackedToast>
  );
}
