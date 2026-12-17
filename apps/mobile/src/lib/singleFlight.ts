// One run at a time. A call while a run is going joins it, and asks for one
// more run when it ends, so what changed meanwhile is read too; many calls
// during one run still make only that one extra run. The Templates tab's
// refresh uses it: mount, NetInfo, AppState and a save can all ask at once,
// and each queued edit must go out once.
export function singleFlight(task: () => Promise<void>): () => Promise<void> {
  let current: Promise<void> | null = null;
  let again = false;
  return function run() {
    if (current) {
      again = true;
      return current;
    }
    current = (async () => {
      try {
        do {
          again = false;
          await task().catch(() => undefined);
        } while (again);
      } finally {
        current = null;
      }
    })();
    return current;
  };
}
