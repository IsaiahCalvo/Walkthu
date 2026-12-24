import { useEffect, useRef } from "react";
import { HomeIcon } from "./home-icons";

/**
 * Survey's Ctrl K / ⌘K hint (hub.css .kbd, KAL-907 round 3): its mono face,
 * 11px regular in the quiet grey on the field's own fill, 1px 5px padding,
 * 4px corners and a 1px line in the border grey, which reads as almost
 * none. It sits where Survey's does, 10px in from the field's right edge
 * (its 1px line and 9px padding). Gone on a phone or a touch-only screen.
 * The face is Survey's --font-mono, Geist Mono (round 5 S9); it stays
 * while the field has words, as Survey's does.
 */
export const SEARCH_HINT =
  "pointer-events-none absolute right-[10px] top-1/2 -translate-y-1/2 rounded-[4px] border border-[var(--rule)] bg-[var(--surface-2)] px-[5px] py-px font-[var(--font-mono)] text-[11px] font-normal leading-[1.4] text-[var(--ink-muted)] phone:hidden max-[420px]:hidden [@media(hover:none)_and_(pointer:coarse)]:hidden";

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
  shortcut = false,
  compact = false,
  narrow = false,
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
  /** The page's own search: Ctrl K / ⌘K puts the cursor in it and it shows
   * the hint. One per page. */
  shortcut?: boolean;
  compact?: boolean;
  /** 200px, as Survey's in an open project's head; the row's width where
   * that head is too narrow for one row. */
  narrow?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut) return;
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
  }, [shortcut]);
  const hint = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
  // The words stop 8px short of the hint, as Survey's do.
  const hintRoom = hint === "Ctrl K" ? "desk:pr-[70px]!" : "desk:pr-[44px]!";
  return (
    <label className={`relative block ${narrow ? "w-[200px] @max-[820px]:w-full" : "w-[240px]"} min-w-[140px] shrink max-[420px]:min-w-0 phone:w-full pointer-coarse:py-2 pointer-coarse:-my-2 phone:py-2 phone:-my-2 phone:min-w-0! phone:flex-1`} data-home-control={controlKey}>
      <span className="sr-only">{label}</span>
      <HomeIcon
        name="search"
        size={13}
        className={`pointer-events-none absolute left-[10px] top-1/2 -translate-y-1/2 ${compact ? "max-[360px]:hidden" : ""}`}
        style={{ color: "var(--ink-muted)" }}
      />
      <input
        ref={input}
        // Plain text, as Survey's: no browser "x" beside the hint, and Escape
        // ends the typing and keeps the words (a search field would empty).
        type="text"
        role="searchbox"
        enterKeyHint="search"
        value={value}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur();
        }}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder && placeholder !== label ? label : undefined}
        placeholder={compact ? "Search" : placeholder ?? label}
        className={`h-7 w-full rounded-[6px] border border-[var(--edge)] bg-[var(--paper)] pl-[30px] pr-[9px] text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--text-muted)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] focus:outline-solid focus:outline-2 focus:outline-offset-1 focus:outline-[var(--focus)] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:h-auto phone:min-h-[44px] phone:text-[14px] h-7! min-h-7! phone:text-[16px]! phone:placeholder:text-[12px] text-ellipsis ${shortcut ? `${hintRoom} desk:text-[12px]! desk:max-[420px]:pr-1! ${compact ? "max-[360px]:pl-2! max-[360px]:pr-1!" : ""}` : ""}`}
      />
      {shortcut && (
        <kbd aria-hidden="true" data-search-hint="" className={SEARCH_HINT}>
          {hint}
        </kbd>
      )}
    </label>
  );
}
