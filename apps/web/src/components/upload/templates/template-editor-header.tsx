import { useRef, useState, type CSSProperties } from "react";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { MAX_TEMPLATE_DESCRIPTION_LENGTH, SharedBadge } from "./template-navigation";
import { categoryCountLabel } from "./template-panel-model";

type TemplateEditorHeaderProps = {
  template: TemplateRecord;
  renaming: boolean;
  renameDraft: string;
  onRenameDraftChange: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: (draft: string) => void;
  onCancelRename: () => void;
  /** Why the draft name can't be saved (blank, too long), or null. */
  renameProblem?: (draft: string) => string | null;
  /** A tap on the Shared badge says why the template can't be changed. */
  onExplain?: (reason: string) => void;
  /** Saves a new description; blank clears it. Absent: the line only shows. */
  onSaveDescription?: (draft: string) => void;
  /** A template someone else owns: no rename, no description edit, a Shared badge. */
  readOnly?: boolean;
  /** The phone's one card: its count sits in the page head, beside the way back. */
  phone?: boolean;
};

export function TemplateEditorHeader({
  template,
  renaming,
  renameDraft,
  onRenameDraftChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
  renameProblem,
  onExplain,
  onSaveDescription,
  readOnly = false,
  phone = false,
}: TemplateEditorHeaderProps) {
  const trimmedRenameLength = renameDraft.trim().length;
  const renameTooLong = trimmedRenameLength > MAX_TEMPLATE_NAME_LENGTH;
  // The one name rule (KAL-933): a name that can't be saved keeps the field
  // open with the reason under it; nothing is reverted or lost.
  const [renameHint, setRenameHint] = useState<string | null>(null);
  const shownHint =
    renameHint ??
    (renameTooLong
      ? `Template name is too long (${trimmedRenameLength}/${MAX_TEMPLATE_NAME_LENGTH} chars).`
      : null);
  const tryCommit = () => {
    if (renameDraft.trim() === template.name.trim()) {
      setRenameHint(null);
      onCancelRename();
      return;
    }
    const reason = renameProblem?.(renameDraft) ?? null;
    if (reason) {
      setRenameHint(reason);
      return;
    }
    setRenameHint(null);
    onCommitRename(renameDraft);
  };

  return (
    <div
      className={`flex items-start justify-between gap-4 border-b ${phone ? "px-3 py-3" : "px-5 py-4"}`}
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="min-w-0 flex-1">
        {renaming && !readOnly ? (
          <>
            <input
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              value={renameDraft}
              onChange={(event) => {
                onRenameDraftChange(event.target.value);
                if (renameHint) setRenameHint(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  tryCommit();
                } else if (event.key === "Escape") {
                  setRenameHint(null);
                  onCancelRename();
                }
              }}
              onBlur={tryCommit}
              aria-label="Template name"
              aria-invalid={Boolean(shownHint) || undefined}
              aria-describedby={shownHint ? "template-rename-hint" : undefined}
              className="inline-block w-auto max-w-full origin-left bg-transparent p-0 pb-[2px] text-[22px] font-bold leading-[1.2] tracking-[-0.6px] focus:outline-none"
              style={
                {
                  borderBottom: `1px solid ${shownHint ? "var(--destructive)" : "var(--accent)"}`,
                  color: "var(--ink)",
                  fieldSizing: "content",
                  minWidth: "1ch",
                  transform: "scale(1.04)",
                } as CSSProperties & { fieldSizing?: "content" | "fixed" }
              }
            />
            {shownHint ? (
              <p
                id="template-rename-hint"
                role="status"
                className="mt-1 text-[12px] leading-[1.35]"
                style={{ color: "var(--danger-text)" }}
              >
                {shownHint}
              </p>
            ) : null}
          </>
        ) : (
          <div className={`flex min-w-0 gap-1 ${phone ? "items-start" : "items-center"}`}>
            <h2
              // Survey's template title: 22px bold with no line under it. A
              // line shows under the mouse, where a double-click renames.
              className={`${readOnly ? "" : "rename-target cursor-text hover:border-[var(--edge)]"} inline-block w-auto max-w-full align-bottom origin-left border-b border-transparent p-0 pb-[2px] font-bold leading-[1.2] transition-[transform,color,border-color] duration-[var(--motion-state)] ease-[var(--ease-state)] ${phone ? "overflow-visible whitespace-normal break-words text-[18px] tracking-[-0.4px]" : "truncate text-[22px] tracking-[-0.6px]"}`}
              style={{ color: "var(--ink)" }}
              data-tip={readOnly ? template.name : `${template.name} — Double-click to rename`}
              data-tip-side="below"
              onDoubleClick={readOnly ? undefined : () => onStartRename()}
            >
              {template.name}
            </h2>
            {readOnly ? (
              <SharedBadge onExplain={onExplain} />
            ) : (
              <RenameButton label="Rename template" onClick={() => onStartRename()} />
            )}
          </div>
        )}
        {onSaveDescription && !readOnly ? (
          <DescriptionField
            key={template.id}
            description={template.description}
            onSave={onSaveDescription}
          />
        ) : template.description ? (
          <p className="mt-1 text-[12px]" style={{ color: "var(--ink-muted)" }}>
            {template.description}
          </p>
        ) : null}
      </div>
      {phone ? null : (
        <div
          className="shrink-0 pt-1 text-right text-[11px] font-medium tabular-nums"
          style={{ color: "var(--ink-soft)" }}
        >
          <div>{categoryCountLabel(template.nodeTypes.length)}</div>
        </div>
      )}
    </div>
  );
}

/**
 * The template's one-line description, edited where it shows: a click opens
 * the field, Enter or leaving saves, Escape keeps the old words. With none
 * yet, a quiet "Add a description" stands in its place.
 */
function DescriptionField({
  description,
  onSave,
}: {
  description: string | null;
  onSave: (draft: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(description ?? "");
  // Escape then the field's blur must not also save.
  const finished = useRef(false);
  if (editing) {
    const finish = (save: boolean) => {
      if (finished.current) return;
      finished.current = true;
      setEditing(false);
      if (save) onSave(draft);
      else setDraft(description ?? "");
    };
    return (
      <input
        autoFocus
        aria-label="Template description"
        placeholder="What this template is for"
        value={draft}
        maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            finish(false);
          }
        }}
        onBlur={() => finish(true)}
        className="mt-1 block w-full min-w-0 bg-transparent p-0 pb-[2px] text-[12px] leading-[1.5] outline-none placeholder:text-[var(--ink-quiet)] phone:text-[16px]"
        style={{ color: "var(--ink)", borderBottom: "1px solid var(--accent)" }}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        finished.current = false;
        setDraft(description ?? "");
        setEditing(true);
      }}
      data-tip={description ? "Edit the description" : undefined}
      data-tip-side="below"
      className="mt-1 block max-w-full cursor-text truncate border-b border-transparent pb-[2px] text-left text-[12px] leading-[1.5] transition-[color,border-color] duration-[var(--motion-state)] ease-[var(--ease-state)] hover:border-[var(--edge)] pointer-coarse:min-h-[44px] phone:min-h-[44px] phone:whitespace-normal"
      style={{ color: description ? "var(--ink-muted)" : "var(--ink-quiet)" }}
    >
      {description || "Add a description"}
    </button>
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
      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:-my-2 phone:h-11 phone:w-11 phone:min-h-[44px] phone:min-w-[44px] phone:-my-2"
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
