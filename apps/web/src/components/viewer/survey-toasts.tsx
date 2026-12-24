"use client";

import { useEffect, useState } from "react";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";
import { StackedToast } from "@/components/toast-stack";
import type { ToastKind } from "@/lib/motion";

type SurveyToast = {
  id: string;
  message: string;
  type?: "info" | "success" | "warn" | "error";
  action?: { label: string; onClick: () => void; id?: string };
  /** A prompt that points at the page lets presses through to it. */
  passThrough?: boolean;
};
type Shown = SurveyToast & { open: boolean };

const KIND: Record<NonNullable<SurveyToast["type"]>, ToastKind> = {
  info: "info",
  success: "success",
  warn: "warning",
  error: "error",
};
const KEPT = 6;

/**
 * Shows what the code shared with Survey says through its `showToast`
 * (vendor utils/toast.js), in this app's own toast stack.
 */
export function SurveyToasts() {
  const [toasts, setToasts] = useState<Shown[]>([]);
  useEffect(() => {
    const close = (id: string) =>
      setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, open: false } : toast)));
    const onToast = (event: Event) => {
      const toast = (event as CustomEvent<SurveyToast>).detail;
      if (!toast?.message) return;
      // The same words twice show once, on a fresh clock, as in Survey; an
      // Undo for another thing is its own toast.
      const same = (one: Shown) => one.message === toast.message && one.action?.id === toast.action?.id;
      setToasts((current) => [...current.filter((one) => !same(one)).slice(1 - KEPT), { ...toast, open: true }]);
    };
    const onDismiss = (event: Event) => close((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener("app-toast", onToast);
    window.addEventListener("app-toast-dismiss", onDismiss);
    return () => {
      window.removeEventListener("app-toast", onToast);
      window.removeEventListener("app-toast-dismiss", onDismiss);
    };
  }, []);

  const close = (id: string) =>
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, open: false } : toast)));
  return toasts.map((toast) => (
    <StackedToast key={toast.id} show={toast.open} kind={KIND[toast.type ?? "error"]} onDone={() => close(toast.id)}>
      <div role={toast.type === "error" ? "alert" : "status"} className={`${toast.type === "error" ? TOAST_ERROR : TOAST}${toast.passThrough ? " pointer-events-none!" : ""}`}>
        <span>{toast.message}</span>
        {toast.action ? (
          <button
            type="button"
            className={TOAST_ACTION}
            onClick={() => {
              close(toast.id);
              toast.action?.onClick();
            }}
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
    </StackedToast>
  ));
}
