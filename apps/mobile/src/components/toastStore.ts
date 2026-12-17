// The toast queue behind <ToastHost/> (Survey src/utils/toastQueue.js and
// ToastHost.jsx). Plain TypeScript so tests can drive it without React Native.
//
//   toast.show("Saved")
//   toast.show({ type: "error", message: "Couldn't open the page." })
//   toast.show({ message: "Node deleted", action: { label: "Undo", onPress: undo } })
//
// Info and success stay 3s, warn and error 9s, and a toast with an action
// stays 9s so there is time to press it. A tap dismisses a toast. At most
// three show at once; a fourth pushes the oldest out.
import { TOAST_DURATION_MS } from "@/lib/motion";

export type ToastType = "info" | "success" | "warn" | "error";

export type ToastInput = {
  message: string;
  type?: ToastType;
  /** One calm text action, such as Undo. It runs once and closes the toast. */
  action?: { label: string; onPress: () => void };
  /** Milliseconds; 0 or Infinity keeps it until it is dismissed. */
  duration?: number;
};

export type ToastItem = {
  id: number;
  type: ToastType;
  message: string;
  action?: { label: string; onPress: () => void };
  duration: number;
  /** True while it plays its exit; the host removes it after. */
  leaving: boolean;
};

export const TOAST_MAX = 3;

/** How long a toast stays before it leaves by itself. */
export function toastDuration(input: Pick<ToastInput, "type" | "duration" | "action">): number {
  if (input.duration === Infinity) return Infinity;
  if (typeof input.duration === "number" && Number.isFinite(input.duration)) {
    return input.duration > 0 ? input.duration : Infinity;
  }
  const base = TOAST_DURATION_MS[input.type ?? "info"];
  return input.action ? Math.max(base, TOAST_DURATION_MS.error) : base;
}

type Timer = ReturnType<typeof setTimeout>;

export function createToastStore(clock: {
  setTimeout: (run: () => void, ms: number) => Timer;
  clearTimeout: (timer: Timer) => void;
} = { setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: (timer) => clearTimeout(timer) }) {
  let items: ToastItem[] = [];
  let nextId = 1;
  const timers = new Map<number, Timer>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  function dismiss(id: number) {
    const timer = timers.get(id);
    if (timer !== undefined) clock.clearTimeout(timer);
    timers.delete(id);
    if (!items.some((item) => item.id === id && !item.leaving)) return;
    items = items.map((item) => (item.id === id ? { ...item, leaving: true } : item));
    emit();
  }

  function remove(id: number) {
    const timer = timers.get(id);
    if (timer !== undefined) clock.clearTimeout(timer);
    timers.delete(id);
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return;
    items = next;
    emit();
  }

  function show(input: ToastInput | string): number {
    const value = typeof input === "string" ? { message: input } : input;
    const item: ToastItem = {
      id: nextId++,
      type: value.type ?? "info",
      message: value.message,
      action: value.action,
      duration: toastDuration(value),
      leaving: false,
    };
    items = [...items, item];
    const staying = items.filter((entry) => !entry.leaving);
    if (staying.length > TOAST_MAX) {
      for (const old of staying.slice(0, staying.length - TOAST_MAX)) {
        const timer = timers.get(old.id);
        if (timer !== undefined) clock.clearTimeout(timer);
        timers.delete(old.id);
        items = items.map((entry) => (entry.id === old.id ? { ...entry, leaving: true } : entry));
      }
    }
    if (Number.isFinite(item.duration)) {
      timers.set(item.id, clock.setTimeout(() => dismiss(item.id), item.duration));
    }
    emit();
    return item.id;
  }

  /** Runs a toast's action once and closes it. */
  function runAction(id: number) {
    const item = items.find((entry) => entry.id === id);
    if (!item || item.leaving) return;
    dismiss(id);
    item.action?.onPress();
  }

  return {
    show,
    dismiss,
    remove,
    runAction,
    getSnapshot: () => items,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type ToastStore = ReturnType<typeof createToastStore>;

/** The app's one toast stack. <ToastHost/> in App.tsx shows it. */
export const toastStore = createToastStore();

export const toast = {
  show: (input: ToastInput | string) => toastStore.show(input),
  info: (message: string) => toastStore.show({ type: "info", message }),
  success: (message: string) => toastStore.show({ type: "success", message }),
  warn: (message: string) => toastStore.show({ type: "warn", message }),
  error: (message: string) => toastStore.show({ type: "error", message }),
  dismiss: (id: number) => toastStore.dismiss(id),
};
