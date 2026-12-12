/**
 * The search field in Survey's page head (KAL-851), shared by Documents,
 * Projects and Templates: a 28px field with a magnifier, no hover tint, and
 * the 2px focus ring 1px off the box. Its label is its placeholder.
 */
export function HomeSearchField({
  label,
  value,
  onChange,
  controlKey,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Home's page head glides its controls by this key (use-home-glide). */
  controlKey?: string;
}) {
  return (
    <label className="relative block w-[240px] min-w-[140px] shrink max-sm:w-full" data-home-control={controlKey}>
      <span className="sr-only">{label}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute left-[9px] top-1/2 h-[13px] w-[13px] -translate-y-1/2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        style={{ color: "var(--ink-muted)" }}
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5 L14 14" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="h-7 w-full rounded-[6px] border border-[var(--edge)] bg-[var(--paper)] pl-[30px] pr-[9px] text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--text-muted)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] focus:outline-solid focus:outline-2 focus:outline-offset-1 focus:outline-[var(--focus)] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] max-sm:h-auto max-sm:min-h-[44px] max-sm:text-[14px]"
      />
    </label>
  );
}
