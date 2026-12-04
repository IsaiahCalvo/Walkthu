export function createMarkWriteQueue() {
  let tail = Promise.resolve();
  return (write: () => Promise<void>) => {
    const pending = tail.then(write);
    // A failed write must not prevent later edits from running.
    tail = pending.catch(() => undefined);
    return pending;
  };
}
