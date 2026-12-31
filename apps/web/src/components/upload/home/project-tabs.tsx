"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";

export type ProjectTab = "files" | "photos" | "activity";

const TABS: readonly { key: ProjectTab; label: string }[] = [
  { key: "files", label: "Files" },
  { key: "activity", label: "Activity" },
  { key: "photos", label: "Photos" },
];

const TAB =
  "-mb-px inline-flex h-8 cursor-pointer items-center rounded-t-[6px] border-b-2 px-3 text-[12px] font-semibold focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)] phone:h-10 phone:text-[14px]";

/** Survey's tabs on a project (projectItems.css .project-items-tabs), with
 * the ones Walkthru has. The left and right arrows move between them. The
 * files' search and view stand at the end of their line, or under them where
 * the pane is narrow (Survey's .projects-open-tabs). */
export function ProjectTabs({ value, onChange, tools }: { value: ProjectTab; onChange: (tab: ProjectTab) => void; tools?: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = (TABS.findIndex(({ key }) => key === value) + step + TABS.length) % TABS.length;
    onChange(TABS[at].key);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[at]?.focus();
  };
  return (
    <div className="flex shrink-0 flex-wrap items-center border-b border-[var(--rule)]">
    <div
      ref={list}
      role="tablist"
      aria-label="Project"
      className="flex flex-[1_0_auto] gap-0.5 px-3.5 pt-2 phone:px-3 phone:pt-1"
      onKeyDown={onKeyDown}
    >
      {TABS.map(({ key, label }) => {
        const on = key === value;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`project-tab-${key}`}
            aria-selected={on}
            aria-controls="project-tab-panel"
            tabIndex={on ? 0 : -1}
            data-project-tab={key}
            className={`${TAB} ${on
              ? "border-b-[var(--accent)] text-[var(--ink)]"
              : "border-b-transparent text-[var(--ink-muted)] hover:bg-[var(--hover-ground)] hover:text-[var(--ink)] active:bg-[var(--pressed-ground)]"}`}
            onClick={() => onChange(key)}
          >
            {label}
          </button>
        );
      })}
    </div>
    {tools ? <div className="flex min-h-10 min-w-0 flex-[0_1_auto] items-center gap-2 px-3.5">{tools}</div> : null}
    </div>
  );
}
