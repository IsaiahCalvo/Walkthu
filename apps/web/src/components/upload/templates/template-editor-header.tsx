import type { CSSProperties } from "react";
import type { TemplateRecord } from "@/lib/walkthroughs";

type TemplateEditorHeaderProps = {
  template: TemplateRecord;
  renaming: boolean;
  renameDraft: string;
  onRenameDraftChange: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: (draft: string) => void;
  onCancelRename: () => void;
};

export function TemplateEditorHeader({
  template,
  renaming,
  renameDraft,
  onRenameDraftChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
}: TemplateEditorHeaderProps) {
  return (
    <div
      className="flex items-end justify-between gap-4 border-b pb-5"
      style={{ borderColor: "var(--rule)" }}
    >
      <div>
        <p
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Editing kit
        </p>
        {renaming ? (
          <input
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            value={renameDraft}
            onChange={(event) => onRenameDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                onCommitRename(renameDraft);
              } else if (event.key === "Escape") {
                onCancelRename();
              }
            }}
            onBlur={() => onCommitRename(renameDraft)}
            maxLength={80}
            className="mt-1 inline-block w-auto origin-left bg-transparent p-0 pb-[2px] text-[24px] font-medium leading-[1.05] tracking-[-0.015em] focus:outline-none"
            style={
              {
                borderBottom: "1px solid var(--accent)",
                color: "var(--ink)",
                fieldSizing: "content",
                minWidth: "1ch",
                transform: "scale(1.04)",
              } as CSSProperties & { fieldSizing?: "content" | "fixed" }
            }
          />
        ) : (
          <h2
            className="rename-target mt-1 inline-block w-auto origin-left cursor-text p-0 pb-[2px] text-[24px] font-medium leading-[1.05] tracking-[-0.015em] transition-[transform,color] duration-150"
            style={{
              color: "var(--ink)",
              borderBottom: "1px solid var(--ink)",
            }}
            title="Double-click to rename template"
            onDoubleClick={onStartRename}
          >
            {template.name}
          </h2>
        )}
        {template.description ? (
          <p className="mt-1 text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {template.description}
          </p>
        ) : null}
      </div>
      <div
        className="text-right font-mono text-[10px] uppercase tracking-[0.08em]"
        style={{ color: "var(--ink-quiet)" }}
      >
        <div>{template.nodeTypes.length} categories</div>
      </div>
    </div>
  );
}
