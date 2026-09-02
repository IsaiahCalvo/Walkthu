import { useEffect, useRef, useState } from "react";
import type { TemplateRecord } from "@/lib/walkthroughs";

type TemplateDropupProps = {
  templates: TemplateRecord[];
  activeTemplateId: string | null;
  onChange: (id: string | null) => void;
  placement?: "floating" | "command-bar";
};

export function TemplateDropup({
  templates,
  activeTemplateId,
  onChange,
  placement = "floating",
}: TemplateDropupProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? null;
  const disabled = templates.length === 0;

  useEffect(() => {
    if (!open) return;
    function onDocPointer(e: PointerEvent) {
      if (!wrapperRef.current) return;
      if (!wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (disabled) return;
    console.log("[node-dock] template dropup", { open: !open });
    setOpen((v) => !v);
  }

  function pick(id: string | null) {
    setOpen(false);
    onChange(id);
  }

  return (
    <div
      ref={wrapperRef}
      className="relative flex flex-col justify-center border-l border-r border-[var(--border-1)] px-1"
    >
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        data-open={open}
        className="flex min-w-[64px] items-center gap-1 rounded-sm px-1 py-1 text-left transition-colors hover:bg-[var(--bg-elev-1)] disabled:opacity-50"
        title={activeTemplate?.name ?? "Template"}
      >
        <span className="truncate text-[10px] font-medium text-[var(--text-primary)]">
          {activeTemplate?.name ?? "— None —"}
        </span>
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={`h-2.5 w-2.5 flex-shrink-0 text-[var(--text-muted)] transition-transform ${
            open ? "rotate-0" : "rotate-180"
          }`}
        >
          <path
            d="M4 10 8 6l4 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && templates.length > 0 ? (
        <div
          role="menu"
          className={`absolute left-1/2 z-40 w-[160px] max-w-[calc(100vw-40px)] -translate-x-1/2 overflow-hidden rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.55)] backdrop-blur ${placement === "command-bar" ? "top-full mt-1" : "bottom-full mb-1"}`}
        >
          {templates.map((t) => {
            const isActive = t.id === activeTemplateId;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => pick(t.id)}
                className={`flex w-full items-center justify-between gap-1.5 rounded-sm px-2 py-1 text-left text-[10.5px] transition-colors ${
                  isActive
                    ? "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--text-primary)]"
                    : "text-[var(--text-primary)] hover:bg-[var(--bg-elev-1)]"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="shrink-0 text-[9px] tabular-nums text-[var(--text-muted)]">
                  {t.nodeTypes.length}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
