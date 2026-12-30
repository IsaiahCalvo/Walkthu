import { useRef, useState } from "react";
import { AnchoredLayer, DismissBarrier } from "./markup-style-controls";
import { leavingProps, useExitPresence } from "./use-exit-presence";
import type { TemplateRecord } from "@/lib/walkthroughs";

type TemplateDropupProps = {
  templates: TemplateRecord[];
  activeTemplateId: string | null;
  onChange: (id: string | null) => void;
};

export function TemplateDropup({
  templates,
  activeTemplateId,
  onChange,
}: TemplateDropupProps) {
  const [open, setOpen] = useState(false);
  // The menu goes back the way it came on the menu exit time.
  const [shown, leaving] = useExitPresence(open);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? null;
  const disabled = templates.length === 0;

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
      className="relative flex flex-col justify-center border-l border-r border-[var(--border-1)] px-1"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        disabled={disabled}
        data-open={open}
        className="row-zone flex min-w-[64px] items-center gap-1 rounded-sm px-1 py-1 text-left transition-colors enabled:hover:bg-[var(--bg-elev-1)] disabled:cursor-not-allowed disabled:opacity-50"
        title={activeTemplate?.name ?? "Template"}
      >
        <span className="truncate text-[10px] font-medium text-[var(--text-primary)]">
          {activeTemplate?.name ?? "None"}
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

      {shown && templates.length > 0 ? (
        <>
          {open ? <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={() => setOpen(false)} menu /> : null}
          <AnchoredLayer anchorRef={buttonRef} align="center">
            {(side) => (
              <div ref={menuRef} role={leaving ? undefined : "menu"} aria-label={leaving ? undefined : "Node template"} data-side={side}
                {...leavingProps(leaving)}
                className="chrome-menu min-w-[160px]">
                {templates.map((t) => {
                  const isActive = t.id === activeTemplateId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      onClick={() => pick(t.id)}
                      className={`menu-row flex h-7 w-full items-center justify-between rounded-sm text-left transition-colors ${
                        isActive
                          ? "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--text-primary)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-elev-1)]"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{t.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-muted)]">
                        {t.nodeTypes.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
    </div>
  );
}
