export function createPdfPreviewCompletion(
  onReady: (preview: string) => void,
  onError: () => void,
  timeoutMs = 30000,
) {
  let done = false;
  const timer = setTimeout(() => finish(onError), timeoutMs);

  function cancel() {
    done = true;
    clearTimeout(timer);
  }

  function finish(callback: () => void) {
    if (done) return;
    cancel();
    callback();
  }

  return {
    ready: (preview: string) => finish(() => onReady(preview)),
    error: () => finish(onError),
    cancel,
  };
}
