import { useRef, useState, type ReactNode } from "react";
import { documentListCsv } from "@walkthrough/shared";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { saveBlob } from "@/components/viewer/export-download";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useBackLayer } from "@/lib/back-layer";
import { DOCUMENT_EXPORT } from "./home-control-classes";
import { HOME_SORTS, firstSortDir, type HomeSort } from "./home-sort";
import { LIST_DENSITIES, type HomeDensity } from "./home-columns";
import type { Walkthrough } from "./home-types";
import { HomeIcon } from "./home-icons";
import { useHomeToast } from "./home-toast";
import { HOME_VIEW_LABEL, HOME_VIEWS, type HomeView } from "./home-views";
import { EDITED_CHOICES, NO_PROJECT, type HomeFilter } from "./home-filter-model";

/** The phone's Show and filters (Survey's DocumentsLedger mobile sort menu):
 * what the desktop's rail and Filter hold, since a phone has neither. */
export type PhoneShowFilters = {
  view: HomeView;
  onView: (view: HomeView) => void;
  /** Each view's count, from the listed files. */
  viewCounts: Record<HomeView, number>;
  /** Labels on listed files, with how many carry each. */
  labelRows: ReadonlyArray<{ label: string; count: number }>;
  filter: HomeFilter;
  onFilter: (filter: HomeFilter) => void;
  projects: { projects: ReadonlyArray<{ id: string; name: string }>; hasNone: boolean };
};

export function DocumentListControl({ phone, rows, busy, partial, sort, onSort, density, onDensity, show }: {
  phone: boolean;
  rows: Walkthrough[];
  busy: boolean;
  partial: boolean;
  sort: HomeSort;
  onSort: (sort: HomeSort) => void;
  /** The phone's list sizes share this menu, as Survey's phone does. */
  density?: HomeDensity;
  onDensity?: (density: HomeDensity) => void;
  /** The phone menu's Show, labels, Project and Edited groups. */
  show?: PhoneShowFilters;
}) {
  const disabled = !rows.length || busy;
  const { confirm, dialog } = useConfirmDialog();
  const { show: showToast } = useHomeToast();
  const exportList = async () => {
    if (disabled) return;
    const count = `${rows.length} document${rows.length === 1 ? "" : "s"}`;
    if (partial && !await confirm({
      title: `Export ${count}?`,
      message: `Only ${count} ${rows.length === 1 ? "is" : "are"} loaded. To include more, cancel and load more documents first.`,
      confirmLabel: "Export list",
    })) return;
    saveBlob(new Blob([documentListCsv(rows)], { type: "text/csv;charset=utf-8" }), "Walkthru documents.csv");
    showToast({ text: `Exported ${count}` });
  };
  if (!phone) return (
    <>
    <button type="button" className={DOCUMENT_EXPORT} data-home-control="export" aria-label="Export list"
      data-tip="Export the displayed documents as a CSV" disabled={disabled} onClick={() => void exportList()}>
      <HomeIcon name="download" />
      <span className="[@media(max-width:1099px)]:hidden">Export list</span>
    </button>
    {dialog}
    </>
  );
  return (
    <>
    <PhoneShowSortMenu sort={sort} onSort={onSort} density={density} onDensity={onDensity}
      show={show} exportDisabled={disabled} onExport={() => void exportList()} />
    {dialog}
    </>
  );
}

const pickedLabel = (filter: HomeFilter) => (filter.labels.length === 1 ? filter.labels[0] : null);

/**
 * Survey's phone Show / Sort control (DocumentsLedger mobileSortControl,
 * hub.css .documents-mobile-filter, KAL-907 round 5): a 28px outlined box
 * with a 12px filter glyph and the live label (the picked view, label,
 * project or Edited range, else the sort), filled when a filter is on. Its
 * menu (176px, 44px rows, ✓ and ↑↓ at the right) holds Show (views with
 * counts, then labels with counts), Project (ticks that keep it open),
 * Edited, Sort (File, Project, Last opened, Created, Last edited, Pages,
 * Size), the list sizes and Export list.
 */
export function PhoneShowSortMenu({ sort, onSort, density, onDensity, show, exportDisabled, onExport }: {
  sort: HomeSort;
  onSort: (sort: HomeSort) => void;
  density?: HomeDensity;
  onDensity?: (density: HomeDensity) => void;
  show?: PhoneShowFilters;
  exportDisabled: boolean;
  onExport: () => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBackLayer(open, close);
  const onKeys = useMenuKeyboard({ open, menuRef, triggerRef: buttonRef, onClose: close });

  const sortLabel = HOME_SORTS.find(([key]) => key === sort.key)?.[1] ?? "Last edited";
  const label = show ? pickedLabel(show.filter) : null;
  const projectLabel = show && show.filter.projects.length === 1
    ? (show.filter.projects[0] === NO_PROJECT ? "Not in a project" : show.projects.projects.find((p) => p.id === show.filter.projects[0])?.name ?? null)
    : show && show.filter.projects.length > 1 ? `${show.filter.projects.length} projects` : null;
  const editedLabel = show && show.filter.edited !== "any" ? EDITED_CHOICES.find(([key]) => key === show.filter.edited)?.[1] ?? null : null;
  const filteredLabel = show
    ? label || (show.view !== "all" ? HOME_VIEW_LABEL[show.view] : null) || projectLabel || editedLabel
    : null;

  const row = (
    key: string,
    text: ReactNode,
    on: boolean,
    run: () => void,
    role: "menuitemradio" | "menuitemcheckbox" = "menuitemradio",
    mark?: string,
    extra?: Record<string, string>,
  ) => (
    <button key={key} type="button" role={role} aria-checked={on}
      className={on ? "is-active" : ""} onClick={run} {...extra}>
      <span className="home-sort-menu__label">{text}</span>
      <span aria-hidden="true">{mark ?? (on ? "✓" : "")}</span>
    </button>
  );

  return (
    <span className="home-sort-control">
      <button ref={buttonRef} type="button"
        className={`home-sort-control__button${filteredLabel ? " is-filtered" : ""}`}
        data-home-control="sort" data-home-show-button="" aria-label="Show and sort documents"
        aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen((value) => !value)}>
        <HomeIcon name="filter" size={12} />
        <span className="min-w-0 truncate">{filteredLabel || sortLabel}</span>
      </button>
      {open ? (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[180]" onPointerDown={(event) => { event.preventDefault(); close(); }} />
          <div ref={menuRef} role="menu" aria-label="Show and sort documents" className="home-sort-menu" data-plain-states=""
            data-testid="home-sort-menu" onKeyDown={(event) => { if (event.key === "Tab") close(); onKeys(event); }}>
            {show ? (
              <>
                <div className="home-sort-menu__heading" role="presentation">Show</div>
                {HOME_VIEWS.map((key) => row(`v:${key}`, <>{HOME_VIEW_LABEL[key]}<span className="home-sort-menu__count">{show.viewCounts[key]}</span></>,
                  show.view === key && !label, () => {
                    show.onView(key);
                    if (label) show.onFilter({ ...show.filter, labels: [] });
                    close();
                  }, "menuitemradio", undefined, { "data-home-view": key }))}
                {show.labelRows.map(({ label: name, count }) => row(`t:${name}`,
                  <><HomeIcon name="tag" size={11} /><span className="min-w-0 truncate">{name}</span><span className="home-sort-menu__count">{count}</span></>,
                  Boolean(label && label.toLowerCase() === name.toLowerCase()), () => {
                    const only = Boolean(label && label.toLowerCase() === name.toLowerCase());
                    show.onFilter({ ...show.filter, labels: only ? [] : [name] });
                    close();
                  }, "menuitemradio", undefined, { "data-home-tag": name }))}
                <div className="home-sort-menu__separator" role="separator" />
                {show.projects.projects.length || show.projects.hasNone ? (
                  <>
                    <div className="home-sort-menu__heading" role="presentation" data-home-phone-filter="project">Project</div>
                    {[...show.projects.projects, ...(show.projects.hasNone ? [{ id: NO_PROJECT, name: "Not in a project" }] : [])].map((project) => {
                      const on = show.filter.projects.includes(project.id);
                      return row(`p:${project.id}`, <span className="min-w-0 truncate">{project.name}</span>, on, () => {
                        // A tick list: it stays open for more ticks.
                        show.onFilter({
                          ...show.filter,
                          projects: on ? show.filter.projects.filter((id) => id !== project.id) : [...show.filter.projects, project.id],
                        });
                      }, "menuitemcheckbox", undefined, { "data-home-phone-project": project.id });
                    })}
                    <div className="home-sort-menu__separator" role="separator" />
                  </>
                ) : null}
                <div className="home-sort-menu__heading" role="presentation" data-home-phone-filter="edited">Edited</div>
                {EDITED_CHOICES.map(([key, text]) => row(`e:${key}`, text, show.filter.edited === key, () => {
                  show.onFilter({ ...show.filter, edited: key });
                  close();
                }, "menuitemradio", undefined, { "data-home-phone-edited": key }))}
                <div className="home-sort-menu__separator" role="separator" />
              </>
            ) : null}
            <div className="home-sort-menu__heading" role="presentation">Sort</div>
            {HOME_SORTS.map(([key, text]) => {
              const on = sort.key === key;
              return row(`s:${key}`, text, on, () => {
                onSort({ key, dir: on ? (sort.dir === "asc" ? "desc" : "asc") : firstSortDir(key) });
                close();
              }, "menuitemradio", on ? (sort.dir === "asc" ? "↑" : "↓") : "", { "data-home-sort": key });
            })}
            {onDensity ? (
              <>
                <div className="home-sort-menu__separator" role="separator" />
                {LIST_DENSITIES.map(([key, text]) => row(`d:${key}`, text, density === key, () => {
                  onDensity(key);
                  close();
                }, "menuitemradio", undefined, { "data-home-density": key }))}
              </>
            ) : null}
            <div className="home-sort-menu__separator" role="separator" />
            <button type="button" role="menuitem" aria-disabled={exportDisabled || undefined}
              onClick={() => { if (exportDisabled) return; close(); onExport(); }}>
              <span className="home-sort-menu__label"><HomeIcon name="download" size={13} />Export list</span>
              <span />
            </button>
          </div>
        </>
      ) : null}
    </span>
  );
}
