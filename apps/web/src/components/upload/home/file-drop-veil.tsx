import { HomeIcon } from "./home-icons";

/**
 * What a card shows while files from the computer are held over it: Survey's
 * light tint over the whole card and one small card that says what a drop
 * does (FileDropOverlay.jsx), inside the suite's 2px accent outline. Put it
 * last in a positioned card. It never takes the pointer, so the drag keeps
 * reaching the list under it.
 */
export function FileDropVeil({ label, hint }: { label: string; hint?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="file-drop-veil"
      className="home-file-drop pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[inherit] px-3 border-2 border-[var(--accent)]"
    >
      <FileDropCard label={label} hint={hint} />
    </div>
  );
}

/** The small card itself: an icon, what a drop does, and where the files go. */
export function FileDropCard({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="inline-flex max-w-[min(420px,100%)] items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-[13px] leading-[1.35] text-[var(--text-1)] shadow-[var(--shadow-popover)]">
      <span className="grid h-8 w-8 flex-none place-items-center rounded-[8px] bg-[var(--surface-3)]">
        <HomeIcon name="upload" size={18} style={{ width: 18, height: 18 }} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold">{label}</span>
        {hint ? <span className="text-[12px] text-[var(--text-3)]">{hint}</span> : null}
      </span>
    </div>
  );
}
