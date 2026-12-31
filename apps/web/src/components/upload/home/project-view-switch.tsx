"use client";

import { useState, type KeyboardEvent } from "react";
import { HomeIcon } from "./home-icons";

export type ProjectView = "list" | "grid";
const KEY = "walkthru.home.projects.view";
const VIEWS = [{ key: "list", label: "List", icon: "listView" }, { key: "grid", label: "Grid", icon: "gridView" }] as const;

/** How a project shows its files, remembered on this device. */
export function useProjectView(): [ProjectView, (view: ProjectView) => void] {
  const [view, setView] = useState<ProjectView>(() => {
    try {
      return window.localStorage.getItem(KEY) === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  return [view, (next) => {
    setView(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  }];
}

/** Survey's list / grid switch: two joined 28px buttons, the picked one filled. */
export function ProjectViewSwitch({ view, onView }: { view: ProjectView; onView: (view: ProjectView) => void }) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next = view === "list" ? "grid" : "list";
    onView(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-view=${next}]`)?.focus();
  };
  return (
    <div role="radiogroup" aria-label="View" className="flex flex-none gap-0.5" onKeyDown={onKeyDown}>
      {VIEWS.map(({ key, label, icon }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={view === key}
          aria-label={label}
          data-tip={label}
          data-tip-side="below"
          data-view={key}
          tabIndex={view === key ? 0 : -1}
          onClick={() => onView(key)}
          className={`touch-hit relative grid h-7 w-7 place-items-center rounded-[6px] border phone:h-11 phone:w-11 transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${
            view === key
              ? "cursor-default border-[var(--edge)] bg-[var(--bg-elev-3)] text-[var(--ink)]"
              : "cursor-pointer border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--ink)]"
          }`}
        >
          <HomeIcon name={icon} size={14} />
        </button>
      ))}
    </div>
  );
}
