"use client";

import { useState } from "react";
import { PROJECT_NAME_MAX } from "@/lib/suite/project-types";
import { buttonClass } from "./home-control-classes";

/**
 * The open project's name being renamed where it stands, as Survey's
 * (ProjectsFolderTree projectNameField). Enter saves, Escape backs out, and
 * leaving the field keeps what was typed until Cancel or Save. The draft is
 * one project's: another project on screen shows its own name.
 */
export function useProjectNameDraft(
  project: { id: string; name: string } | null,
  onSave: (id: string, name: string) => void,
) {
  const [draft, setDraft] = useState<{ id: string; value: string } | null>(null);
  const value = project ? (draft?.id === project.id ? draft.value : project.name) : "";
  const trimmed = value.trim();
  const dirty = Boolean(project && trimmed && trimmed !== project.name);
  return {
    value,
    dirty,
    edit: (next: string) => { if (project) setDraft({ id: project.id, value: next }); },
    cancel: () => setDraft(null),
    save: () => {
      setDraft(null);
      if (project && dirty) onSave(project.id, trimmed);
    },
  };
}

type ProjectNameDraft = ReturnType<typeof useProjectNameDraft>;

/** A field as wide as its words, with a dotted line under it on hover and
 * while typing (globals.css .home-rename-field, Survey's .hub-rename). */
export function ProjectNameField({ draft }: { draft: ProjectNameDraft }) {
  return (
    <span className="home-rename-field" data-value={draft.value}>
      <input
        size={1}
        value={draft.value}
        maxLength={PROJECT_NAME_MAX}
        aria-label="Project name"
        data-tip="Click to rename"
        spellCheck={false}
        onChange={(event) => draft.edit(event.target.value)}
        onDoubleClick={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Enter") draft.save();
          else draft.cancel();
          event.currentTarget.blur();
        }}
      />
    </span>
  );
}

/** Cancel and Save beside the page's count while the name differs, 22px tall
 * so the row they join keeps its height (Survey's .hub-desktop-save-row). */
export function ProjectNameSaveRow({ draft }: { draft: ProjectNameDraft }) {
  if (!draft.dirty) return null;
  return (
    <span className="-my-1 ml-2 inline-flex items-center gap-2 align-middle">
      <button type="button" className={`${buttonClass("ghost")} h-[22px]!`} onClick={draft.cancel}>Cancel</button>
      <button type="button" className={`${buttonClass("primary")} h-[22px]!`} onClick={draft.save}>Save</button>
    </span>
  );
}
