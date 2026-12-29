/**
 * Tells the other tabs of this browser something this tab learned.
 *
 * All tabs share the work that waits on this device, and any of them may send
 * it. The one that sent it gets the server's answer; the tab where it was made
 * would go on showing it as waiting (KAL-1048).
 */
export type TabLine<T> = {
  tell: (message: T) => void;
  /** Hears the other tabs, never this one, until the returned function runs. */
  hear: (listener: (message: T) => void) => () => void;
};

export function createTabLine<T>(name: string): TabLine<T> {
  const listeners = new Set<(message: T) => void>();
  // One for both ways: a second one in this tab would hear the first.
  let channel: BroadcastChannel | null | undefined;
  const open = () => {
    if (channel !== undefined) return channel;
    try {
      channel = typeof window === "undefined" ? null : new BroadcastChannel(name);
    } catch {
      channel = null;
    }
    if (channel) {
      channel.onmessage = ({ data }) => {
        for (const listener of [...listeners]) listener(data as T);
      };
    }
    return channel;
  };
  return {
    tell(message) {
      try {
        open()?.postMessage(message);
      } catch {
        // The other tab shows it right after its next load.
      }
    },
    hear(listener) {
      open();
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
