import { Spinner } from "@/components/spinner";
import { buttonClass } from "@/components/dialog-look";
import { MicrosoftCodeBox } from "./microsoft-code-box";

/**
 * Survey's connect step in a OneDrive window: one line on why, one full-width
 * button that waits in place, and under it how to open Microsoft's page again
 * or type the code of a sign-in finished elsewhere.
 */
export function MicrosoftConnectStep({ why, label, waiting, error, onConnect, onDone }: {
  why: string;
  label: string;
  waiting: boolean;
  error?: string;
  onConnect: () => void;
  onDone: () => void;
}) {
  return (
    <div className="border-t border-[var(--rule)] px-[18px] pb-4 pt-3 text-[12px] leading-[1.5] text-[var(--ink-muted)]">
      <p>{why}</p>
      <button
        type="button"
        disabled={waiting}
        aria-busy={waiting || undefined}
        onClick={onConnect}
        className={`mt-3 w-full gap-2 aria-busy:!cursor-progress ${buttonClass("primary", "md")}`}
      >
        {waiting ? <Spinner size={14} color="currentColor" /> : null}
        {waiting ? "Waiting for Microsoft…" : label}
      </button>
      {waiting ? (
        <p className="mt-2">
          Say yes on the Microsoft page. Walkthru finishes on its own. Closed it?{" "}
          <button type="button" className="cursor-pointer text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--ink)]" onClick={onConnect}>
            Open it again
          </button>
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-[var(--danger-text)]">{error}</p> : null}
      <MicrosoftCodeBox onDone={onDone} />
    </div>
  );
}
