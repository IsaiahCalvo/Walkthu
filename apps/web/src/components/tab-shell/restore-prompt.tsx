"use client";

type Props = {
  tabCount: number;
  onAccept: () => void;
  onDecline: () => void;
};

export function RestorePrompt({ tabCount, onAccept, onDecline }: Props) {
  const noun = tabCount === 1 ? "walkthrough" : "walkthroughs";

  return (
    <div
      data-testid="restore-prompt"
      className="viewer-editorial fixed inset-0 z-[1000] flex items-center justify-center bg-[rgba(19,19,21,0.96)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-prompt-heading"
    >
      <div className="w-[390px] rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-5 text-[var(--text-primary)] shadow-[0_18px_45px_rgba(0,0,0,0.42)]">
        <h2
          id="restore-prompt-heading"
          className="text-[14px] font-semibold leading-5"
        >
          Reopen your tabs?
        </h2>
        <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
          You had {tabCount} {noun} open last time.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDecline}
            className="h-9 rounded-[2px] border border-[var(--border-2)] bg-transparent px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
          >
            Just Home
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="h-9 rounded-[2px] border border-[var(--accent)] bg-[var(--accent)] px-3 text-[12px] font-medium text-[#131315] transition-colors hover:brightness-105"
          >
            Reopen tabs
          </button>
        </div>
      </div>
    </div>
  );
}
