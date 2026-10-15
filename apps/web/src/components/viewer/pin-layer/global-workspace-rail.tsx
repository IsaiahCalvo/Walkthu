"use client";

import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { MediaIcon } from "./popup-icon-row";

export const RAIL_OPEN_WIDTH = "min(388px, 100%)";
export const RAIL_CLOSED_WIDTH = "48px";

const RAIL_TEXT_MUTED = "var(--text-muted)";
const RAIL_ACCENT = "var(--accent)";

export type WorkspaceTab = "notes" | "media" | "audio" | "actions";

type WorkspaceIconName =
  | "notes"
  | "media"
  | "audio"
  | "actions";

const TABS: Array<{ id: WorkspaceTab; label: string; icon: WorkspaceIconName }> = [
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "media", label: "Media", icon: "media" },
  { id: "audio", label: "Audio", icon: "audio" },
  { id: "actions", label: "Summary", icon: "actions" },
];

function WorkspaceIcon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: WorkspaceIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  switch (name) {
    case "notes":
      return (
        <svg {...common}>
          <path
            d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M14 3v5h5M8 13h8M8 17h6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "audio":
      return (
        <svg {...common}>
          <path d="M4 13v-2M8 17V7M12 20V4M16 17V7M20 13v-2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case "media":
      return <MediaIcon size={size} color={color} />;
    case "actions":
      return (
        <svg {...common}>
          <path
            d="M9 6h11M9 12h11M9 18h11"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function GlobalWorkspaceRail({
  open,
  activeTab,
  onOpenChange,
  onSelectTab,
  onTabIntent,
  railControls,
  children,
}: {
  open: boolean;
  activeTab: WorkspaceTab;
  onOpenChange: (open: boolean) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onTabIntent?: (tab: WorkspaceTab) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <aside
      data-testid="global-workspace-panel"
      data-open={open}
      className="pointer-events-auto absolute inset-y-0 right-0 z-[80] min-h-0 overflow-visible bg-[var(--bg-chrome)] text-[var(--text-primary)]"
      style={{ width: open ? "388px" : RAIL_CLOSED_WIDTH, maxWidth: "100%" }}
    >
      <div className="absolute inset-y-0 right-0 flex min-h-0 w-12 flex-col overflow-x-hidden overflow-y-auto border-l border-[var(--border-1)] bg-[var(--bg-chrome)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="global-workspace-tab-strip" role="region" aria-label="Workspace tabs and floor plan controls" tabIndex={0}>
        <div className="flex shrink-0 flex-col gap-1 px-[1px] pb-[2px] pt-2" aria-label="Workspace panels">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <div key={tab.id} className="group relative">
                <button
                  type="button"
                  onPointerEnter={() => onTabIntent?.(tab.id)}
                  onPointerDown={() => onTabIntent?.(tab.id)}
                  onFocus={() => onTabIntent?.(tab.id)}
                  onClick={() => open && isActive ? onOpenChange(false) : onSelectTab(tab.id)}
                  className="flex h-11 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                  aria-label={tab.label}
                  title={tab.label}
                  aria-expanded={open && isActive}
                  aria-controls={open && isActive ? panelId : undefined}
                >
                  <WorkspaceIcon name={tab.icon} size={18} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                </button>
                <div className="pointer-events-none absolute right-full top-1/2 z-[2000] mr-2 -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-opacity group-hover:opacity-100">
                  {tab.label}
                </div>
              </div>
            );
          })}
        </div>
        {railControls ? (
          <div className="mt-auto shrink-0 border-t border-[var(--border-1)] bg-[var(--bg-chrome)] px-[1px] py-2" data-testid="global-workspace-floor-controls">
            {cloneElement(railControls, { railOpen: false })}
          </div>
        ) : null}
      </div>
      <div
        id={panelId}
        data-testid="global-workspace-body"
        hidden={!open}
        className={open
          ? `absolute inset-y-0 left-0 right-12 flex min-h-0 min-w-0 flex-col overflow-x-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] ${activeTab === "notes" ? "overflow-y-hidden" : "overflow-y-auto"}`
          : "hidden"}
      >
        {children}
      </div>
    </aside>
  );
}
