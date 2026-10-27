"use client";

import { cloneElement, useId, useRef, type ReactElement, type ReactNode } from "react";
import { RailPanelHeader, useRailPanelMotion } from "../rail-panel-chrome";
import { useTooltip } from "../survey/tabs/Tooltip";
import { MediaIcon } from "./popup-icon-row";

export const RAIL_OPEN_WIDTH = "308px";
export const RAIL_CLOSED_WIDTH = "48px";

const RAIL_TEXT_MUTED = "var(--text-secondary)";
const RAIL_ACCENT = "var(--accent)";

export type WorkspaceTab = "notes" | "media" | "audio" | "actions";

type WorkspaceIconName = "notes" | "media" | "audio" | "actions";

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
  railControls,
  onTabIntent,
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
  const tip = useTooltip();
  const railRef = useRef<HTMLElement>(null);
  const panelId = useId();
  const { leaving, layoutOpen } = useRailPanelMotion(open);
  const title = TABS.find(tab => tab.id === activeTab)!.label;
  return (
    <aside
      ref={railRef}
      data-testid="global-workspace-panel"
      data-open={open}
      className="pointer-events-none absolute inset-y-0 right-0 z-[80] flex flex-col overflow-visible border-l border-[var(--border-1)] bg-transparent text-[var(--text-primary)]"
      style={{ width: layoutOpen ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH, maxWidth: "100%" }}
    >
      <div id={panelId} hidden={!layoutOpen} inert={!open} data-side="right" data-leaving={leaving} data-testid="global-workspace-body" style={{ width: 260, maxWidth: "calc(100% - 48px)" }} className="viewer-rail-panel pointer-events-auto absolute inset-y-0 right-12 flex min-w-0 flex-col border-r border-[var(--border-1)] bg-[var(--bg-chrome)]">
          <RailPanelHeader title={title} onClose={fromKeyboard => {
            onOpenChange(false);
            if (fromKeyboard) railRef.current?.querySelector<HTMLButtonElement>(`button[aria-label="${title}"]`)?.focus();
          }} />
          <div className={`min-h-0 flex-1 overflow-x-hidden ${activeTab === "notes" ? "overflow-y-hidden" : "overflow-y-auto"}`}>{children}</div>
        </div>
      <div data-testid="global-workspace-tab-strip" role="region" aria-label="Workspace tabs and floor plan controls" tabIndex={0} className="pointer-events-auto absolute inset-y-0 right-0 z-[1] flex w-[47px] flex-col overflow-y-auto bg-[var(--bg-chrome)]">
        <div className="relative flex flex-col gap-1 p-2">
          {TABS.map((tab) => {
            const isActive = open && activeTab === tab.id;
            return (
              <div key={tab.id} className="group relative">
                <button
                  type="button"
                  {...tip(tab.label, "left")}
                  onPointerEnter={() => onTabIntent?.(tab.id)}
                  onPointerDown={() => onTabIntent?.(tab.id)}
                  onFocus={() => onTabIntent?.(tab.id)}
                  aria-controls={isActive ? panelId : undefined}
                  onClick={() => {
                    if (open && isActive) onOpenChange(false);
                    else onSelectTab(tab.id);
                  }}
                  className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                  aria-label={tab.label}
                  aria-expanded={open && isActive}
                >
                  <WorkspaceIcon name={tab.icon} size={18} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                </button>

              </div>
            );
          })}
        </div>
        {railControls ? (
          <div className="mt-auto border-t border-[var(--border-1)] py-2">
            {cloneElement(railControls, { railOpen: false })}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
