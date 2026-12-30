import { useRef, useState } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useBackLayer } from "@/lib/back-layer";
import type { ArchiveFilter, ArchiveSort } from "./archive-panel";
import { HomeIcon } from "./home-icons";

const SORTS: ReadonlyArray<{ key: ArchiveSort["key"]; label: string; first: ArchiveSort["dir"] }> = [
  { key: "name", label: "File", first: "asc" },
  { key: "archived", label: "Most recently archived", first: "desc" },
];

/**
 * A phone's one control beside Archive's search, as Survey's phone Archive
 * (ArchiveScreen .archive-mobile-search-row): the button names the type shown,
 * else the sort, and its menu holds both. A phone list has no column heads.
 */
export function PhoneArchiveMenu({ filters, filter, onFilter, sort, onSort }: {
  filters: ReadonlyArray<{ id: ArchiveFilter; label: string }>;
  filter: ArchiveFilter;
  onFilter: (filter: ArchiveFilter) => void;
  sort: ArchiveSort;
  onSort: (sort: ArchiveSort) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBackLayer(open, close);
  const onKeys = useMenuKeyboard({ open, menuRef, triggerRef: buttonRef, onClose: close });
  const filtered = filter !== "all";
  const label = filtered
    ? filters.find(({ id }) => id === filter)?.label
    : sort.key === "archived" && sort.dir === "asc" ? "Oldest archived" : SORTS.find(({ key }) => key === sort.key)?.label;
  return (
    <span className="home-sort-control max-w-[50%]!">
      <button ref={buttonRef} type="button" className={`home-sort-control__button${filtered ? " is-filtered" : ""}`}
        data-testid="archive-filter" aria-label="Show and sort Archive" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen((value) => !value)}>
        <HomeIcon name="filter" size={12} />
        <span className="min-w-0 truncate">{label}</span>
      </button>
      {open ? (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[180]" onPointerDown={(event) => { event.preventDefault(); close(); }} />
          <div ref={menuRef} role="menu" aria-label="Show and sort Archive" className="home-sort-menu w-[200px]!" data-plain-states=""
            onKeyDown={(event) => { if (event.key === "Tab") close(); onKeys(event); }}>
            <div className="home-sort-menu__heading" role="presentation">Show</div>
            {filters.map(({ id, label: text }) => (
              <button key={id} type="button" role="menuitemradio" aria-checked={filter === id} className={filter === id ? "is-active" : ""}
                onClick={() => { onFilter(id); close(); }}>
                <span className="home-sort-menu__label">{text}</span>
                <span aria-hidden="true">{filter === id ? "✓" : ""}</span>
              </button>
            ))}
            <div className="home-sort-menu__separator" role="separator" />
            <div className="home-sort-menu__heading" role="presentation">Sort</div>
            {SORTS.map(({ key, label: text, first }) => {
              const on = sort.key === key;
              return (
                <button key={key} type="button" role="menuitemradio" aria-checked={on} className={on ? "is-active" : ""}
                  onClick={() => { onSort({ key, dir: on ? (sort.dir === "asc" ? "desc" : "asc") : first }); close(); }}>
                  <span className="home-sort-menu__label">{text}</span>
                  <span aria-hidden="true">{on ? (sort.dir === "asc" ? "↑" : "↓") : ""}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </span>
  );
}
