"use client";

export type ToolId =
  | "select"
  | "pan"
  | "place-node"
  | "notes"
  | "pen"
  | "highlighter"
  | "eraser"
  | "photo"
  | "video";

export const VIEWER_TOOLS: Array<{
  id: ToolId;
  icon:
    | "select-option-1"
    | "pan-option-2"
    | "record-node"
    | "notes-option-1"
    | "survey-pen"
    | "survey-highlighter"
    | "survey-eraser-ccw"
    | "photo-option-1"
    | "recording-option-2";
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
  {
    id: "notes",
    icon: "notes-option-1",
    label: "Notes",
    ariaLabel: "Notes tool",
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
  {
    id: "photo",
    icon: "photo-option-1",
    label: "Photo",
    ariaLabel: "Add photo tool",
  },
  {
    id: "video",
    icon: "recording-option-2",
    label: "Recording",
    ariaLabel: "Recording tool",
  },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  /**
   * Called when the notes button is clicked, BYPASSING onToolChange.
   * The notes button is a momentary action (toggles the drawer) not a persistent
   * tool selection — activeTool must NOT change when notes is clicked (NOTE-01 / D-35).
   */
  onNotesClick?: () => void;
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

function ViewerToolIcon({ icon }: { icon: IconName }) {
  const stroke = lineAttrs();

  switch (icon) {
    case "select-option-1":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path
            d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
          <path
            d="M13 13l6 6"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
        </svg>
      );
    case "pan-option-2":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path
            d="M5 9l-3 3 3 3M9 5l3-3 3 3M19 9l3 3-3 3M9 19l3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
          <path
            d="M2 12h20M12 2v20"
            fill="none"
            opacity="0.2"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
          <path
            d="M12 2v20M2 12h20"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
        </svg>
      );
    case "record-node":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3.4" fill="currentColor" />
        </svg>
      );
    case "notes-option-1":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path d="M16 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" {...stroke} />
          <path d="M16 3v5a2 2 0 0 0 2 2h2M8 13h7M8 17h4" {...stroke} />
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
        <span
          aria-hidden="true"
          className="block h-5 w-5 bg-white"
          style={{
            mask: "url('/highlighter-icon.svg') center / contain no-repeat",
            WebkitMask: "url('/highlighter-icon.svg') center / contain no-repeat",
          }}
        />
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
    case "photo-option-1":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path d="m14.5 4 1.6 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.9l1.6-2Z" {...stroke} />
          <circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "recording-option-2":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="3" y="6" width="12.5" height="12" rx="2" {...stroke} />
          <path d="m15.5 10 5-3v10l-5-3Z" {...stroke} />
        </svg>
      );
  }
}

export function ViewerToolbar({ activeTool, onToolChange, onNotesClick }: Props) {
  function handleClick(toolId: ToolId) {
    if (toolId === "notes") {
      // Notes is a momentary action — toggle the drawer, do NOT change activeTool (NOTE-01).
      onNotesClick?.();
      return;
    }
    onToolChange(toolId);
  }

  return (
    <div
      data-testid="viewer-toolbar"
      className="absolute left-4 top-4 z-20 flex flex-col gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
    >
      {VIEWER_TOOLS.map((tool) => {
        const isActive = tool.id === activeTool;
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => handleClick(tool.id)}
            data-tool={tool.id}
            data-active={isActive}
            aria-label={tool.ariaLabel}
            title={tool.label}
            className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors ${
              isActive
                ? "bg-[var(--accent)] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            }`}
          >
            <ViewerToolIcon icon={tool.icon} />
          </button>
        );
      })}
    </div>
  );
}
