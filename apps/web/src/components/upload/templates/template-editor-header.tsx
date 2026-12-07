import type { CSSProperties } from "react";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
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
  const trimmedRenameLength = renameDraft.trim().length;
  const renameTooLong = trimmedRenameLength > MAX_TEMPLATE_NAME_LENGTH;

  return (
    <div
      className="flex items-start justify-between gap-4 border-b px-5 py-4"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="min-w-0">
        {renaming ? (
          <>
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
              aria-invalid={renameTooLong || undefined}
              className="inline-block w-auto max-w-full origin-left bg-transparent p-0 pb-[2px] text-[22px] font-bold leading-[1.2] tracking-[-0.6px] focus:outline-none"
              style={
                {
                  borderBottom: `1px solid ${renameTooLong ? "var(--destructive)" : "var(--accent)"}`,
                  color: "var(--ink)",
                  fieldSizing: "content",
                  minWidth: "1ch",
                  transform: "scale(1.04)",
                } as CSSProperties & { fieldSizing?: "content" | "fixed" }
              }
            />
            {renameTooLong ? (
              <p
                role="status"
                className="mt-1 text-[11px]"
                style={{ color: "var(--danger-text)" }}
              >
                Template name is too long ({trimmedRenameLength}/{MAX_TEMPLATE_NAME_LENGTH} chars).
              </p>
            ) : null}
          </>
        ) : (
          <div className="flex min-w-0 items-center gap-1 max-sm:items-start">
            <h2
              // Survey's template title: 22px bold with no line under it. A
              // line shows under the mouse, where a double-click renames.
              className="rename-target inline-block w-auto max-w-full truncate align-bottom origin-left cursor-text border-b border-transparent p-0 pb-[2px] text-[22px] font-bold leading-[1.2] tracking-[-0.6px] transition-[transform,color,border-color] duration-[var(--motion-state)] ease-[var(--ease-state)] hover:border-[var(--edge)] max-sm:overflow-visible max-sm:whitespace-normal max-sm:break-words max-sm:[text-overflow:clip]"
              style={{ color: "var(--ink)" }}
              data-tip={`${template.name} — Double-click to rename`}
              data-tip-side="below"
              onDoubleClick={onStartRename}
            >
              {template.name}
            </h2>
            <RenameButton label="Rename template" onClick={onStartRename} />
          </div>
        )}
        {template.description ? (
          <p className="mt-1 text-[12px]" style={{ color: "var(--ink-muted)" }}>
            {template.description}
          </p>
        ) : null}
      </div>
      <div
        className="shrink-0 pt-1 text-right text-[12px] font-semibold"
        style={{ color: "var(--ink-soft)" }}
      >
        <div>
          {template.nodeTypes.length}{" "}
          {template.nodeTypes.length === 1 ? "category" : "categories"}
        </div>
      </div>
    </div>
  );
}

/** A visible way to rename, beside the double-click: nothing else on screen
 * said a name could be changed. */
export function RenameButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      data-tip-side="below"
      onClick={onClick}
      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:-my-2 max-md:h-11 max-md:w-11 max-md:min-h-[44px] max-md:min-w-[44px] max-md:-my-2"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11.5 2.5l2 2L6 12l-2.6.6L4 10z" />
      </svg>
    </button>
  );
}
