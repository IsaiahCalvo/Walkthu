import { useEffect, useRef } from "react";

/** The network can be up a moment before it carries anything: one more try after this. */
export const SECOND_TRY_MS = 3_000;
/** A box that fails again this soon after the signal came back gets that second try. */
const JUST_BACK_MS = 2_500;

let backAt = Number.NEGATIVE_INFINITY;
if (typeof window !== "undefined") window.addEventListener("online", () => { backAt = Date.now(); });

/** While `failed`, runs `onAgain` when the signal comes back (Survey's useLoadAgainWhenBack). */
export function useTryAgainWhenBack(failed: boolean, onAgain: () => void): void {
  const latest = useRef(onAgain);
  useEffect(() => { latest.current = onAgain; }, [onAgain]);
  useEffect(() => {
    if (!failed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => latest.current();
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(again, SECOND_TRY_MS);
    };
    const back = () => { later(); again(); };
    if (Date.now() - backAt < JUST_BACK_MS) later();
    window.addEventListener("online", back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", back);
    };
  }, [failed]);
}

/**
 * The Try again under a list that did not load. It presses itself when the
 * signal comes back, so nobody has to find it.
 */
export function TryAgainButton({ className, disabled = false, onAgain }: { className?: string; disabled?: boolean; onAgain: () => void }) {
  useTryAgainWhenBack(!disabled, onAgain);
  return <button type="button" className={className} disabled={disabled} onClick={onAgain}>Try again</button>;
}
