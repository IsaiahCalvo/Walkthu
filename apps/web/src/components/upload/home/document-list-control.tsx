import { useState } from "react";
import { documentListCsv } from "@walkthrough/shared";
import { saveBlob } from "@/components/viewer/export-download";
import { DOCUMENT_EXPORT } from "./home-control-classes";
import { HomeRowMenu, menuAtButton, type RowMenuAt } from "./home-row-menu";
import type { HomeSort } from "./home-sort";
import type { Walkthrough } from "./home-types";

const sorts = [
  { key: "edited", label: "Last edited", dir: "desc" },
  { key: "name", label: "File name", dir: "asc" },
  { key: "project", label: "Project", dir: "asc" },
  { key: "size", label: "Size", dir: "desc" },
] as const;

export function DocumentListControl({ phone, rows, busy, partial, sort, onSort }: {
  phone: boolean;
  rows: Walkthrough[];
  busy: boolean;
  partial: boolean;
  sort: HomeSort;
  onSort: (sort: HomeSort) => void;
}) {
  const [at, setAt] = useState<RowMenuAt | null>(null);
  const disabled = !rows.length || busy;
  const exportList = () => {
    if (disabled) return;
    if (partial && !window.confirm(`Only ${rows.length} documents are loaded. Export just these rows? To include more, cancel and load more documents first.`)) return;
    saveBlob(new Blob([documentListCsv(rows)], { type: "text/csv;charset=utf-8" }), "Walkthru documents.csv");
  };
  if (!phone) return (
    <button type="button" className={DOCUMENT_EXPORT} data-home-control="export" aria-label="Export list"
      data-tip="Export the displayed documents as a CSV" disabled={disabled} onClick={exportList}>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2v8m-3-3 3 3 3-3M2 11v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-2" />
      </svg>
      <span className="[@media(max-width:1099px)]:hidden">Export list</span>
    </button>
  );

  return (
    <>
      <button type="button" className={DOCUMENT_EXPORT} data-home-control="sort" aria-label="Sort documents"
        aria-haspopup="menu" aria-expanded={Boolean(at)}
        onClick={event => setAt(at ? null : menuAtButton(event.currentTarget, true))}>
        {sorts.find(item => item.key === sort.key)?.label} {sort.dir === "asc" ? "↑" : "↓"}
      </button>
      <HomeRowMenu at={at} label="Sort documents" onClose={() => setAt(null)}
        items={[
          ...sorts.map(({ key, label }) => ({ key, label: key === sort.key ? label + (sort.dir === "asc" ? " ↑" : " ↓") : label })),
          { key: "export", label: "Export list (CSV)", reason: disabled ? "No documents to export" : null },
        ]}
        onPick={key => {
          setAt(null);
          if (key === "export") return exportList();
          const next = sorts.find(item => item.key === key);
          if (next) onSort({ key: next.key, dir: next.key === sort.key ? (sort.dir === "asc" ? "desc" : "asc") : next.dir });
        }} />
    </>
  );
}
