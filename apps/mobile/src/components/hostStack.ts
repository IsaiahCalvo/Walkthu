// Which <ToastHost/> and <DialogHost/> shows the app's toasts and dialogs.
//
// The root hosts in App.tsx sit under every native Modal, so a toast or a
// confirm asked for from inside one (the camera, the media viewer, the PDF
// editor, a SheetModal) would land behind it. Each of those Modals mounts its
// own pair of hosts (<ModalHosts/>); the newest mounted host of a kind is the
// one that shows, and the others stand down until it unmounts. One store,
// one host on screen, so nothing shows or is announced twice.
import { useEffect, useState } from "react";

export type HostKind = "toast" | "dialog";

export function createHostStack() {
  const stacks: Record<HostKind, number[]> = { toast: [], dialog: [] };
  const listeners = new Set<() => void>();
  let nextId = 1;
  const emit = () => listeners.forEach((listener) => listener());
  return {
    /** Puts a host on top. Returns its id and its removal. */
    mount(kind: HostKind): { id: number; unmount: () => void } {
      const id = nextId++;
      stacks[kind].push(id);
      emit();
      return {
        id,
        unmount: () => {
          const at = stacks[kind].indexOf(id);
          if (at < 0) return;
          stacks[kind].splice(at, 1);
          emit();
        },
      };
    },
    /** The host of this kind that shows now, or null. */
    top: (kind: HostKind): number | null => stacks[kind][stacks[kind].length - 1] ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type HostStack = ReturnType<typeof createHostStack>;

export const hostStack = createHostStack();

/** True while this host is the newest of its kind, so it is the one that shows. */
export function useTopHost(kind: HostKind, stack: HostStack = hostStack): boolean {
  const [state, setState] = useState<{ id: number | null; top: boolean }>({ id: null, top: false });
  useEffect(() => {
    const { id, unmount } = stack.mount(kind);
    const sync = () => setState({ id, top: stack.top(kind) === id });
    sync();
    const off = stack.subscribe(sync);
    return () => {
      off();
      unmount();
    };
  }, [kind, stack]);
  return state.top;
}

/** Toasts already read out by a screen reader, so a host that takes over doesn't read them again. */
const announced = new Set<number>();

export function firstAnnouncement(id: number): boolean {
  if (announced.has(id)) return false;
  announced.add(id);
  if (announced.size > 200) announced.delete(announced.values().next().value as number);
  return true;
}

/** Toasts that already played their entrance, so a host that takes over shows them in place. */
const entered = new Set<number>();

export function firstEntrance(id: number): boolean {
  if (entered.has(id)) return false;
  entered.add(id);
  if (entered.size > 200) entered.delete(entered.values().next().value as number);
  return true;
}
