"use client";

type ToolId =
  | "select"
  | "place-node"
  | "notes"
  | "pen"
  | "highlighter"
  | "photo"
  | "video";

const TOOLS: Array<{
  id: ToolId;
  glyph: string;
  label: string;
  ariaLabel: string;
}> = [
  { id: "select", glyph: "↖", label: "Select / pan", ariaLabel: "Select or pan tool" },
  { id: "place-node", glyph: "●", label: "Place node", ariaLabel: "Place node tool" },
  { id: "notes", glyph: "✎", label: "Notes", ariaLabel: "Notes tool" },
  { id: "pen", glyph: "✒", label: "Pen", ariaLabel: "Pen tool" },
  { id: "highlighter", glyph: "▰", label: "Highlighter", ariaLabel: "Highlighter tool" },
  { id: "photo", glyph: "◉", label: "Photo", ariaLabel: "Add photo tool" },
  { id: "video", glyph: "▶", label: "Video", ariaLabel: "Add video tool" },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
};

export function ViewerToolbar({ activeTool, onToolChange }: Props) {
  return (
    <div
      data-testid="viewer-toolbar"
      className="absolute left-4 top-4 z-10 flex flex-col gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
    >
      {TOOLS.map((tool) => {
        const isActive = tool.id === activeTool;
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => onToolChange(tool.id)}
            data-tool={tool.id}
            data-active={isActive}
            aria-label={tool.ariaLabel}
            title={tool.label}
            className={`flex h-10 w-10 items-center justify-center rounded-md text-[18px] transition-colors ${
              isActive
                ? "bg-[var(--accent)] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            }`}
          >
            <span aria-hidden="true">{tool.glyph}</span>
          </button>
        );
      })}
    </div>
  );
}
