import { useEffect, useRef } from "react";

/**
 * Survey's Ctrl K / ⌘K hint (hub.css .kbd, KAL-907 round 3): its mono face,
 * 11px regular in the quiet grey on the field's own fill, 1px 5px padding,
 * 4px corners and a 1px line in the border grey, which reads as almost
 * none. It sits where Survey's does, 10px in from the field's right edge
 * (its 1px line and 9px padding). Gone on a phone or a touch-only screen.
 * Walkthru ships Geist Mono, not JetBrains Mono, so that is the stand-in
 * where JetBrains Mono isn't on the computer.
 */
export const SEARCH_HINT =
  "pointer-events-none absolute right-[10px] top-1/2 -translate-y-1/2 rounded-[4px] border border-[var(--rule)] bg-[var(--surface-2)] px-[5px] py-px font-['JetBrains_Mono',var(--font-geist-mono),ui-monospace,Menlo,monospace] text-[11px] font-normal leading-[1.4] text-[var(--ink-muted)] phone:hidden [@media(hover:none)_and_(pointer:coarse)]:hidden";

/**
 * The search field in Survey's page head (KAL-851), shared by Documents,
 * Projects and Templates: a 28px field with a magnifier, no hover tint, and
 * the 2px focus ring 1px off the box. Its label is its placeholder.
 */
export function HomeSearchField({
  label,
  placeholder,
  value,
  onChange,
  controlKey,
  documents = false,
  compact = false,
}: {
  label: string;
  /** Words in the empty field, when they differ from its label (Survey's
   * Documents: "Search documents" on a field labelled "Search documents
   * and labels"). */
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  /** Home's page head glides its controls by this key (use-home-glide). */
  controlKey?: string;
  documents?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!documents) return;
    function focusSearch(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey ||
        event.shiftKey || event.key.toLowerCase() !== "k") return;
      const field = input.current;
      if (!field?.offsetParent || field.closest("[inert], [aria-hidden=true]") ||
        document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      field.focus();
      field.select();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [documents]);
  const shortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
  // The words stop 8px short of the hint, as Survey's do.
  const hintRoom = shortcut === "Ctrl K" ? "desk:pr-[70px]!" : "desk:pr-[44px]!";
  return (
    <label className={`relative block w-[240px] min-w-[140px] shrink phone:w-full ${documents ? "phone:min-w-0! phone:flex-1 pointer-coarse:py-2 pointer-coarse:-my-2" : ""}`} data-home-control={controlKey}>
      <span className="sr-only">{label}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className={`pointer-events-none absolute left-[10px] top-1/2 h-[13px] w-[13px] -translate-y-1/2 ${compact ? "max-[360px]:hidden" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        style={{ color: "var(--ink-muted)" }}
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5 L14 14" strokeLinecap="round" />
      </svg>
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder && placeholder !== label ? label : undefined}
        placeholder={compact ? "Search" : placeholder ?? label}
        className={`h-7 w-full rounded-[6px] border border-[var(--edge)] bg-[var(--paper)] pl-[30px] pr-[9px] text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--text-muted)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] focus:outline-solid focus:outline-2 focus:outline-offset-1 focus:outline-[var(--focus)] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:h-auto phone:min-h-[44px] phone:text-[14px] ${documents ? `text-ellipsis ${hintRoom} h-7! min-h-7! desk:text-[12px]! phone:text-[16px]! phone:placeholder:text-[12px] max-[360px]:pl-2! max-[360px]:pr-1!` : ""}`}
      />
      {documents && !value && (
        <kbd aria-hidden="true" data-search-hint="" className={SEARCH_HINT}>
          {shortcut}
        </kbd>
      )}
    </label>
  );
}
