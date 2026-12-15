import { useEffect, useRef } from "react";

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
  documents = false,
  compact = false,
}: {
  label: string;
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
  return (
    <label className={`relative block w-[240px] min-w-[140px] shrink phone:w-full ${documents ? "phone:min-w-0! phone:flex-1 pointer-coarse:py-2 pointer-coarse:-my-2" : ""}`} data-home-control={controlKey}>
      <span className="sr-only">{label}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className={`pointer-events-none absolute left-[9px] top-1/2 h-[13px] w-[13px] -translate-y-1/2 ${compact ? "max-[360px]:hidden" : ""}`}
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
        placeholder={compact ? "Search" : label}
        className={`h-7 w-full rounded-[6px] border border-[var(--edge)] bg-[var(--paper)] pl-[30px] pr-[9px] text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--text-muted)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] focus:outline-solid focus:outline-2 focus:outline-offset-1 focus:outline-[var(--focus)] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:h-auto phone:min-h-[44px] phone:text-[14px] ${documents ? "text-ellipsis desk:pr-12! h-7! min-h-7! desk:text-[12px]! phone:text-[16px]! phone:placeholder:text-[12px] max-[360px]:pl-2! max-[360px]:pr-1!" : ""}`}
      />
      {documents && !value && (
        <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-[var(--edge)] px-1 font-sans text-[10px] text-[var(--ink-muted)] phone:hidden">
          {shortcut}
        </kbd>
      )}
    </label>
  );
}
