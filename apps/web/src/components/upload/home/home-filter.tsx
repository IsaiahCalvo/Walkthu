"use client";

import { useState, type ReactNode } from "react";
import { buttonClass } from "./home-control-classes";
import {
  EDITED_CHOICES,
  EMPTY_HOME_FILTER,
  homeFilterCount,
  NO_PROJECT,
  toggleIn,
  type EditedWithin,
  type HomeFilter,
} from "./home-filter-model";
import { HOME_COLUMNS, type HomeColumnKey } from "./home-columns";
import { HomePopover, useKeptWhileLeaving, type AnchorRect } from "./home-popover";
import { HOME_VIEW_LABEL, HOME_VIEWS, type HomeView } from "./home-views";
import { HomeIcon } from "./home-icons";

/** The count row's 24px icon button (Survey's .home-filter-btn and
 * .section-icon-btn): no padding at rest, a 14px glyph in quiet ink that
 * brightens under the mouse and grows to 108% (92% on a press), never a
 * plate. With a filter on it takes 0 4px 0 5px and a 3px gap for its count.
 * A finger gets 44px round it without moving the row. */
export const COUNT_ROW_BUTTON =
  "home-count-btn relative inline-flex h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center gap-[3px] rounded-[6px] px-0 text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] aria-disabled:cursor-not-allowed aria-disabled:text-[var(--disabled-ink)] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 phone:min-h-[44px] phone:min-w-[44px] phone:[&>svg]:h-[18px] phone:[&>svg]:w-[18px]";

/** Survey's filter glyph: three shortening lines (Icons.jsx filter). */
export function FunnelGlyph() {
  return <HomeIcon name="filter" />;
}

export type FilterProjects = { projects: Array<{ id: string; name: string }>; hasNone: boolean };

/**
 * Home's Filter (KAL-907 round 4), between the file count and Select: the
 * funnel, and once anything is set the number set, in a 14px pill, with the
 * funnel in full ink. It opens a 300px popover under it: Show, Project,
 * Labels, Edited and Columns, each with a line in plain words, and Clear
 * filters at the foot.
 */
export function HomeFilterButton({
  view,
  onView,
  filter,
  onFilter,
  projects,
  labels,
  columns,
  onColumns,
  disabled = false,
}: {
  view: HomeView;
  onView: (view: HomeView) => void;
  filter: HomeFilter;
  onFilter: (filter: HomeFilter) => void;
  projects: FilterProjects;
  /** Every label this person has, a to z. */
  labels: readonly string[];
  columns: readonly HomeColumnKey[];
  onColumns: (columns: HomeColumnKey[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState<{ anchor: AnchorRect; opener: HTMLElement } | null>(null);
  // While it fades out it keeps where it was (KAL-907 round 5: every Home
  // popover leaves on the menu exit).
  const kept = useKeptWhileLeaving(open);
  const count = homeFilterCount(filter, view);
  const off = disabled && !open;
  const word = count ? `Filter, ${count} on` : "Filter";
  return (
    <>
      <button
        type="button"
        data-home-control="filter"
        data-testid="home-filter-button"
        aria-label={word}
        aria-haspopup="dialog"
        aria-expanded={Boolean(open)}
        aria-disabled={off || undefined}
        data-tip={off ? "Nothing to filter" : "Filter"}
        data-tip-side="below"
        data-active={count ? "true" : undefined}
        onClick={(event) => {
          if (off) return;
          const button = event.currentTarget;
          setOpen((was) => (was ? null : { anchor: button.getBoundingClientRect(), opener: button }));
        }}
        data-plain-states=""
        className={`${COUNT_ROW_BUTTON} ${count ? "pl-[5px]! pr-1! text-[var(--ink)]" : ""}`}
      >
        <FunnelGlyph />
        {count ? <span className="home-filter-count" data-testid="home-filter-count">{count}</span> : null}
      </button>
      {kept ? (
        <HomePopover
          leaving={!open}
          anchor={kept.anchor}
          opener={kept.opener}
          label="Filter documents"
          onClose={() => setOpen(null)}
          className="home-filter"
          testId="home-filter-popover"
        >
          <FilterBody
            view={view}
            onView={onView}
            filter={filter}
            onFilter={onFilter}
            projects={projects}
            labels={labels}
            columns={columns}
            onColumns={onColumns}
          />
        </HomePopover>
      ) : null}
    </>
  );
}

function Section({ heading, explainer, children, name }: { heading: string; explainer: string; name: string; children: ReactNode }) {
  const id = `home-filter-${name}`;
  return (
    <section className="home-filter__section" aria-labelledby={id} data-filter-section={name}>
      <div id={id} className="home-filter__heading">{heading}</div>
      <div className="home-filter__explainer">{explainer}</div>
      {children}
    </section>
  );
}

function Option({
  type,
  name,
  checked,
  disabled,
  onChange,
  label,
  hint,
  value,
}: {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
  value: string;
}) {
  return (
    <label className="home-filter__option" data-filter-option={value}>
      <input type={type} name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} />
      {/* Survey's drawn mark: a 10px check in a box, a 6px dot in a ring. */}
      <span className="home-filter__mark" aria-hidden="true">
        {checked ? (type === "radio" ? <span className="home-filter__dot" /> : <HomeIcon name="check" size={10} />) : null}
      </span>
      <span className="home-filter__option-text">
        <span className="home-filter__option-label">{label}</span>
        {hint ? <span className="home-filter__option-hint">{hint}</span> : null}
      </span>
    </label>
  );
}

export function FilterBody({
  view,
  onView,
  filter,
  onFilter,
  projects,
  labels,
  columns,
  onColumns,
}: {
  view: HomeView;
  onView: (view: HomeView) => void;
  filter: HomeFilter;
  onFilter: (filter: HomeFilter) => void;
  projects: FilterProjects;
  labels: readonly string[];
  columns: readonly HomeColumnKey[];
  onColumns: (columns: HomeColumnKey[]) => void;
}) {
  const shown = new Set(columns);
  const empty = homeFilterCount(filter, view) === 0;
  return (
    <>
      <Section name="show" heading="Show" explainer="Which files: everything, or only what is shared.">
        <div className="home-filter__options" role="radiogroup" aria-label="Show">
          {HOME_VIEWS.map((key) => (
            <Option key={key} type="radio" name="home-filter-show" value={key} checked={view === key}
              onChange={() => onView(key)} label={HOME_VIEW_LABEL[key]} />
          ))}
        </div>
      </Section>
      <Section name="project" heading="Project" explainer="Only files in the projects you tick.">
        {projects.projects.length || projects.hasNone ? (
          <div className="home-filter__options">
            {projects.projects.map((project) => (
              <Option key={project.id} type="checkbox" name="home-filter-project" value={project.id}
                checked={filter.projects.includes(project.id)}
                onChange={() => onFilter({ ...filter, projects: toggleIn(filter.projects, project.id) })}
                label={project.name} />
            ))}
            {projects.hasNone ? (
              <Option type="checkbox" name="home-filter-project" value={NO_PROJECT}
                checked={filter.projects.includes(NO_PROJECT)}
                onChange={() => onFilter({ ...filter, projects: toggleIn(filter.projects, NO_PROJECT) })}
                label="Not in a project" />
            ) : null}
          </div>
        ) : (
          <div className="home-filter__explainer mt-1.5">No projects yet</div>
        )}
      </Section>
      <Section name="labels" heading="Labels" explainer="Files with any of the labels you pick.">
        {labels.length ? (
          <div className="home-filter__chips" role="group" aria-label="Labels">
            {labels.map((label) => {
              const on = filter.labels.some((item) => item.toLowerCase() === label.toLowerCase());
              return (
                <button key={label} type="button" data-plain-states="" aria-pressed={on}
                  className={`home-tag-chip is-toggle${on ? " is-on" : ""}`}
                  onClick={() => onFilter({ ...filter, labels: toggleIn(filter.labels, label, (a, b) => a.toLowerCase() === b.toLowerCase()) })}>
                  <span className="home-tag-chip__text">{label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="home-filter__empty">No labels yet</p>
        )}
      </Section>
      <Section name="edited" heading="Edited" explainer="When the file was last changed.">
        <div className="home-filter__options" role="radiogroup" aria-label="Edited">
          {EDITED_CHOICES.map(([key, label]) => (
            <Option key={key} type="radio" name="home-filter-edited" value={key} checked={filter.edited === key}
              onChange={() => onFilter({ ...filter, edited: key as EditedWithin })} label={label} />
          ))}
        </div>
      </Section>
      <Section name="columns" heading="Columns" explainer="What the list shows. Kept on this device.">
        <div className="home-filter__options">
          {HOME_COLUMNS.map((column) => (
            <Option key={column.key} type="checkbox" name="home-filter-columns" value={column.key}
              checked={column.locked || shown.has(column.key)}
              disabled={column.locked}
              onChange={() => onColumns(toggleIn([...columns], column.key))}
              label={column.label} hint={column.explainer} />
          ))}
        </div>
      </Section>
      <div className="home-filter__foot">
        <button
          type="button"
          data-testid="home-filter-clear"
          disabled={empty}
          onClick={() => {
            onFilter(EMPTY_HOME_FILTER);
            if (view !== "all") onView("all");
          }}
          className={buttonClass("word")}
        >
          Clear filters
        </button>
      </div>
    </>
  );
}
