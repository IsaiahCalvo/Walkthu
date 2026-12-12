"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StackedToast } from "@/components/toast-stack";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";

export type HomeToastInput = {
  text: string;
  kind?: "ok" | "error";
  /** An Undo link on the toast; it runs once and closes the toast. */
  undo?: () => void;
};

/** How long a toast stays: longer when it carries an Undo. */
export const HOME_TOAST_MS = 4000;
export const HOME_UNDO_TOAST_MS = 8000;

/**
 * Home's one toast, Survey's (KAL-809) at the bottom centre: what a bulk
 * action did ("Moved 3 documents to Archive"), with Undo where it can be
 * undone, or why a tapped action can't run. A newer toast replaces the one
 * on screen.
 */
export function useHomeToast(): { show: (toast: HomeToastInput) => void; hide: () => void; node: ReactNode } {
  const [toast, setToast] = useState<(HomeToastInput & { id: number }) | null>(null);
  const seq = useRef(0);
  const show = useCallback((next: HomeToastInput) => {
    seq.current += 1;
    setToast({ ...next, id: seq.current });
  }, []);
  const hide = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.undo ? HOME_UNDO_TOAST_MS : HOME_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const card = toast ? (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      data-testid="home-toast"
      className={toast.kind === "error" ? TOAST_ERROR : TOAST}
    >
      <span className="min-w-0">{toast.text}</span>
      {toast.undo ? (
        <button
          type="button"
          className={TOAST_ACTION}
          onClick={() => {
            const undo = toast.undo;
            setToast(null);
            undo?.();
          }}
        >
          Undo
        </button>
      ) : null}
    </div>
  ) : (
    <div className={TOAST} />
  );
  return { show, hide, node: <StackedToast show={toast !== null}>{card}</StackedToast> };
}
