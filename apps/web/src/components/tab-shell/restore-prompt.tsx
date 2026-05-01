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
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-[rgba(15,17,21,0.92)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-prompt-heading"
    >
      <div className="w-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)]">
        <h2
          id="restore-prompt-heading"
          className="text-[15px] font-semibold"
        >
          Reopen your tabs?
        </h2>
        <p className="mt-2 text-[13px] text-[var(--text-muted)]">
          You had {tabCount} {noun} open last time.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDecline}
            className="rounded-md border border-[var(--border-2)] bg-transparent px-4 py-2 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
          >
            Just Home
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
          >
            Reopen tabs
          </button>
        </div>
      </div>
    </div>
  );
}
