/**
 * One send of a walk's waiting work at a time. A send asked for while one is
 * out joins it, and then it goes once more: on a Wi-Fi that has just come good
 * the one that is out was often lost already, and the ask made as the
 * connection came back was lost with it, up to the next timer (KAL-1017).
 */
export function oneRunAtATime<T>(add: (sum: T, more: T) => T) {
  const running = new Map<string, { run: Promise<T>; again: boolean }>();
  return (key: string, send: () => Promise<T>): Promise<T> => {
    const current = running.get(key);
    if (current) {
      current.again = true;
      return current.run;
    }
    const entry = { again: false } as { run: Promise<T>; again: boolean };
    entry.run = (async () => {
      try {
        let sum: T = await send();
        while (entry.again) {
          entry.again = false;
          sum = add(sum, await send());
        }
        return sum;
      } finally {
        running.delete(key);
      }
    })();
    running.set(key, entry);
    return entry.run;
  };
}

export const addCounts = (sum: number, more: number) => sum + more;
