/** This sits under drawing overlays, so it must not invite a tap on the plan. */
export function PageUnavailable() {
  return (
    <div role="alert" className="rounded-md bg-[var(--bg-chrome)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
      {typeof navigator !== "undefined" && navigator.onLine === false
        ? "This page isn’t available offline. Reconnect and reopen the drawing."
        : "Couldn’t load this page. Check your connection and reopen the drawing."}
    </div>
  );
}
