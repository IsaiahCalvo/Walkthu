"use client";

import { useIsReadonly } from "./viewer-mode";

export type ToolId =
  | "select"
  | "pan"
  | "place-node"
  | "pen"
  | "highlighter"
  | "eraser";

export const VIEWER_TOOLS: Array<{
  id: ToolId;
  icon:
    | "select-option-1"
    | "pan-option-2"
    | "record-node"
    | "survey-pen"
    | "survey-highlighter"
    | "survey-eraser-ccw";
  label: string;
  ariaLabel: string;
}> = [
  {
    id: "select",
    icon: "select-option-1",
    label: "Select",
    ariaLabel: "Select tool",
  },
  { id: "pan", icon: "pan-option-2", label: "Pan", ariaLabel: "Pan tool" },
  {
    id: "place-node",
    icon: "record-node",
    label: "Node",
    ariaLabel: "Node tool",
  },
  { id: "pen", icon: "survey-pen", label: "Pen", ariaLabel: "Pen tool" },
  {
    id: "highlighter",
    icon: "survey-highlighter",
    label: "Highlighter",
    ariaLabel: "Highlighter tool",
  },
  {
    id: "eraser",
    icon: "survey-eraser-ccw",
    label: "Eraser",
    ariaLabel: "Eraser tool",
  },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
};

type IconName = (typeof VIEWER_TOOLS)[number]["icon"];

function lineAttrs() {
  return {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.8,
  };
}

function MaskedToolIcon({
  src,
  className = "h-5 w-5",
}: {
  src: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`block bg-current ${className}`}
      style={{
        mask: `url('${src}') center / contain no-repeat`,
        maskMode: "alpha",
        WebkitMask: `url('${src}') center / contain no-repeat`,
      }}
    />
  );
}

function ViewerToolIcon({ icon }: { icon: IconName }) {
  const stroke = lineAttrs();

  switch (icon) {
    case "select-option-1":
      return <MaskedToolIcon src="/toolbar-select.svg" className="h-[22px] w-[22px]" />;
    case "pan-option-2":
      return <MaskedToolIcon src="/toolbar-pan.svg" className="h-[22px] w-[22px]" />;
    case "record-node":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3.4" fill="currentColor" />
        </svg>
      );
    case "survey-pen":
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-5 w-5"
          style={{
            transform: "matrix(1, 0, 0, 1, 0, -0.298866) rotate(630deg) scaleY(-1)",
          }}
        >
          <path
            d="M.75,17.5A.751.751,0,0,1,0,16.75V12.569a.755.755,0,0,1,.22-.53L11.461.8a2.72,2.72,0,0,1,3.848,0L16.7,2.191a2.72,2.72,0,0,1,0,3.848L5.462,17.28a.747.747,0,0,1-.531.22ZM1.5,12.879V16h3.12l7.91-7.91L9.41,4.97ZM13.591,7.03l2.051-2.051a1.223,1.223,0,0,0,0-1.727L14.249,1.858a1.222,1.222,0,0,0-1.727,0L10.47,3.91Z"
            fill="currentColor"
            transform="translate(3.25 3.25)"
          />
        </svg>
      );
    case "survey-highlighter":
      return (
        <MaskedToolIcon src="/highlighter-icon.svg" />
      );
    case "survey-eraser-ccw":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <g transform="rotate(-90 12 12)">
            <g transform="rotate(-45 12 12)">
              <rect x="7" y="4" width="10" height="16" rx="2" {...stroke} />
              <line x1="7" y1="10" x2="17" y2="10" {...stroke} />
            </g>
          </g>
        </svg>
      );
  }
}

// SHARE-01 — Tools available in readonly share-link view. Owner-only mutation
// tools (place-node, pen, highlighter, eraser) are hidden.
// Diagnostic seam `[share:readonly-mutation-blocked]` covers the unlikely case
// of a programmatic dispatch slipping through.
const READONLY_VISIBLE_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan"]);

export function ViewerToolbar({ activeTool, onToolChange }: Props) {
  const isReadonly = useIsReadonly();
  const visibleTools = isReadonly
    ? VIEWER_TOOLS.filter((t) => READONLY_VISIBLE_TOOLS.has(t.id))
    : VIEWER_TOOLS;

  function handleClick(toolId: ToolId) {
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    onToolChange(toolId);
  }

  return (
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      className="absolute left-4 top-4 z-20 flex flex-col gap-1 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
    >
      {visibleTools.map((tool) => {
        const isActive = tool.id === activeTool;
        const iconColorClass =
          isActive
            ? "text-[var(--accent)]"
            : tool.id === "highlighter"
              ? "text-[var(--text-secondary)]"
              : "text-[var(--text-muted)]";
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => handleClick(tool.id)}
            data-tool={tool.id}
            data-active={isActive}
            aria-label={tool.ariaLabel}
            title={tool.label}
            className="flex h-10 w-10 items-center justify-center rounded-[2px] transition-colors hover:bg-[var(--bg-elev-2)]"
          >
            <span className={iconColorClass}>
              <ViewerToolIcon icon={tool.icon} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
