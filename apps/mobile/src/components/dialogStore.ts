// The queue behind <DialogHost/>: the app's one in-app dialog, in Survey's
// look (src/components/DialogCard.jsx, dialogPrompts.jsx), in place of the
// system Alert. Plain TypeScript so tests can drive it.
//
//   if (await confirm({ title: "Sign out of Walkthru?", confirmLabel: "Sign out", danger: true })) …
//   await notice({ title: "Account deleted", message: "…" })
//
// One dialog shows at a time; a second waits until the first has answered.
// Cancel, the X, a tap on the scrim, Android Back and the screen reader's
// escape all answer false.

export type DialogRequest = {
  title: string;
  message?: string;
  /** The action's words. "OK" when left out. */
  confirmLabel?: string;
  /** The cancel's words, or null for a notice with one button. */
  cancelLabel?: string | null;
  /** A destructive action: a solid red button. */
  danger?: boolean;
};

export type DialogItem = Required<Pick<DialogRequest, "title">> & {
  id: number;
  message?: string;
  confirmLabel: string;
  cancelLabel: string | null;
  danger: boolean;
};

type Pending = { item: DialogItem; resolve: (ok: boolean) => void };

export function createDialogStore() {
  const queue: Pending[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  function open(request: DialogRequest): Promise<boolean> {
    return new Promise((resolve) => {
      queue.push({
        item: {
          id: nextId++,
          title: request.title,
          message: request.message,
          confirmLabel: request.confirmLabel ?? "OK",
          cancelLabel: request.cancelLabel === undefined ? "Cancel" : request.cancelLabel,
          danger: Boolean(request.danger),
        },
        resolve,
      });
      if (queue.length === 1) emit();
    });
  }

  /** Answers the dialog on screen (if it is `id`) and brings on the next one. */
  function answer(id: number, ok: boolean) {
    const top = queue[0];
    if (!top || top.item.id !== id) return;
    queue.shift();
    top.resolve(ok);
    emit();
  }

  return {
    open,
    answer,
    /** The dialog to show now, or null. */
    current: (): DialogItem | null => queue[0]?.item ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const dialogStore = createDialogStore();

/** Asks a yes-or-no question in the app's own dialog. Resolves true for the action. */
export function confirm(request: DialogRequest): Promise<boolean> {
  return dialogStore.open(request);
}

/** Tells the person something that needs an OK, in the app's own dialog. */
export async function notice(request: Omit<DialogRequest, "cancelLabel" | "danger">): Promise<void> {
  await dialogStore.open({ ...request, cancelLabel: null });
}
