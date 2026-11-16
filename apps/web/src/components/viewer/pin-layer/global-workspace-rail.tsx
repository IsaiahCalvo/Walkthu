"use client";

import { cloneElement, type ReactElement, type ReactNode } from "react";
import { MediaIcon } from "./popup-icon-row";

export const RAIL_OPEN_WIDTH = "340px";
export const RAIL_CLOSED_WIDTH = "48px";

const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_TEXT = "var(--text-primary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";
const RAIL_ACCENT = "var(--accent)";

export type WorkspaceTab = "notes" | "media" | "audio" | "actions";

type WorkspaceIconName =
  | "notes"
  | "media"
  | "audio"
  | "actions"
  | "chevronLeft"
  | "chevronRight";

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
    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="m15 18-6-6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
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
  children,
}: {
  open: boolean;
  activeTab: WorkspaceTab;
  onOpenChange: (open: boolean) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  children: ReactNode;
}) {
  return (
    <aside
      data-testid="global-workspace-panel"
      data-open={open}
      // A small phone (360x572) or one held sideways (about 340px tall) has
      // less height than the closed rail's icons and zoom controls: there
      // the closed rail scrolls.
      className={`pointer-events-auto absolute inset-y-0 right-0 z-[80] flex flex-col overflow-visible border-l border-[var(--border-1)] bg-[var(--bg-chrome)] text-[var(--text-primary)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] transition-[width] duration-200 ease-out ${
        open
          ? ""
          : "[@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:overflow-x-hidden [@media(max-height:640px)]:[scrollbar-width:none] [@media(max-height:640px)]:[&::-webkit-scrollbar]:hidden"
      }`}
      style={{ width: open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH, maxWidth: "100vw" }}
    >
      <div className="flex justify-start border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
        <button
          type="button"
          aria-label={open ? "Collapse workspace" : "Expand workspace"}
          title={open ? "Collapse workspace" : "Expand workspace"}
          onClick={() => onOpenChange(!open)}
          className="flex items-center justify-center rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] pointer-coarse:p-2"
        >
          <WorkspaceIcon
            name={open ? "chevronRight" : "chevronLeft"}
            size={open ? 16 : 20}
            color={RAIL_TEXT_MUTED}
          />
        </button>
      </div>

      {open ? (
        <>
          <div className="flex overflow-x-auto border-b border-[var(--border-1)] bg-[var(--bg-chrome)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className="flex min-w-[70px] flex-1 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-2 py-[10px] text-[11px] transition-all"
                  style={{
                    background: "transparent",
                    borderBottomColor: "transparent",
                    color: isActive ? RAIL_TEXT : RAIL_TEXT_MUTED,
                    fontWeight: isActive ? 500 : 400,
                  }}
                  onMouseEnter={(event) => {
                    if (!isActive) event.currentTarget.style.background = RAIL_PANEL_BG;
                  }}
                  onMouseLeave={(event) => {
                    if (!isActive) event.currentTarget.style.background = "transparent";
                  }}
                >
                  <WorkspaceIcon name={tab.icon} size={16} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-[var(--bg-chrome)]">
            {children}
          </div>
        </>
      ) : (
        <div className="relative flex flex-col gap-1 bg-[var(--bg-chrome)] p-2 pointer-coarse:px-1">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <div key={tab.id} className="relative">
                <button
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                  aria-label={tab.label}
                  data-tip={tab.label}
                  data-tip-side="left"
                >
                  <WorkspaceIcon name={tab.icon} size={23} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {railControls ? (
        <div className="mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
          {cloneElement(railControls, { railOpen: open })}
        </div>
      ) : null}
    </aside>
  );
}
