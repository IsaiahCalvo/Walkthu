import { TryAgainButton } from "@/components/try-again-button";
import { buttonClass } from "../dialog-look";

/** What did not load, why, and a way to try it again (Survey's Document access). */
export function LoadFailed({ words, onRetry }: { words: string; onRetry: () => void }) {
  return (
    <div className="grid justify-items-start gap-2 px-3 py-2">
      <p role="alert" className="text-[12px] text-[var(--danger-text)]">{words}</p>
      <TryAgainButton className={buttonClass("ghost")} onAgain={onRetry} />
    </div>
  );
}
