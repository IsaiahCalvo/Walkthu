export type AbortablePromiseResult<T> =
  | { aborted: true }
  | { aborted: false; value: T };

export function settlePromiseUnlessAborted<T>(
  pending: Promise<T>,
  signal?: AbortSignal,
): Promise<AbortablePromiseResult<T>> {
  if (!signal) {
    return pending.then((value) => ({ aborted: false, value }));
  }
  if (signal.aborted) return Promise.resolve({ aborted: true });

  return new Promise<AbortablePromiseResult<T>>((resolve, reject) => {
    const handleAbort = () => {
      signal.removeEventListener("abort", handleAbort);
      resolve({ aborted: true });
    };
    signal.addEventListener("abort", handleAbort, { once: true });
    pending.then(
      (value) => {
        signal.removeEventListener("abort", handleAbort);
        resolve({ aborted: false, value });
      },
      (error: unknown) => {
        signal.removeEventListener("abort", handleAbort);
        reject(error);
      },
    );
  });
}
