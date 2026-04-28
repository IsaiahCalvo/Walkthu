"use client";

import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";

type Props = {
  floors: FloorRecord[];
  nodes: NodeRecord[];
  /** floorId → page count, populated by PdfRenderer onPagesLoaded. */
  pdfPageCounts: Record<string, number>;
  /** "<floorId>:<pageIndex>" of the visible page (Phase 3 wires the IO observer). */
  activePageKey: string | null;
  onJump: (floorId: string, pageIndex: number) => void;
};

type RailEntry = {
  key: string; // "<floorId>:<pageIndex>"
  floorId: string;
  pageIndex: number;
  title: string;
  nodeCount: number;
  thumbnailHint: string; // for placeholder before real thumbnails ship
};

function deriveEntries(
  floors: FloorRecord[],
  nodes: NodeRecord[],
  pdfPageCounts: Record<string, number>,
): RailEntry[] {
  const entries: RailEntry[] = [];
  for (const floor of floors) {
    const activeAsset =
      floor.floor_assets.find((a) => a.id === floor.active_asset_id) ??
      floor.floor_assets.find((a) => a.signedUrl) ??
      floor.floor_assets[0];
    const isPdf = activeAsset?.format === "pdf";
    // Phase 2: per-page node counts are NOT yet computable (DB has only
    // floor_id, not page_index/x_pct/y_pct on nodes — see Phase 6 CONC-04).
    // Show floor-level node count on every page entry; correct per-page
    // filtering ships in Phase 3.
    const floorNodeCount = nodes.filter((n) => n.floor_id === floor.id).length;
    if (isPdf) {
      const pageCount = pdfPageCounts[floor.id] ?? 1;
      for (let i = 0; i < pageCount; i++) {
        entries.push({
          key: `${floor.id}:${i}`,
          floorId: floor.id,
          pageIndex: i,
          title: `Page ${i + 1}`,
          nodeCount: floorNodeCount,
          thumbnailHint: "PDF",
        });
      }
    } else {
      const filenameNoExt = (
        activeAsset?.original_filename ?? floor.name
      ).replace(/\.[^.]+$/, "");
      entries.push({
        key: `${floor.id}:0`,
        floorId: floor.id,
        pageIndex: 0,
        title:
          filenameNoExt.slice(0, 24) + (filenameNoExt.length > 24 ? "…" : ""),
        nodeCount: floorNodeCount,
        thumbnailHint: (activeAsset?.format ?? "IMG").toUpperCase(),
      });
    }
  }
  return entries;
}

export function FloorRail({
  floors,
  nodes,
  pdfPageCounts,
  activePageKey,
  onJump,
}: Props) {
  // D-16: rail hidden entirely when zero floors. Returns null so the canvas
  // takes full width.
  if (floors.length === 0) return null;

  const entries = deriveEntries(floors, nodes, pdfPageCounts);

  return (
    <aside
      data-testid="floor-rail"
      className="w-[200px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] py-4 overflow-y-auto"
    >
      <h2 className="px-4 text-[12px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
        Sheets
      </h2>
      <ul className="mt-3 space-y-1 px-2">
        {entries.map((entry) => {
          const isActive = entry.key === activePageKey;
          const wordNode = entry.nodeCount === 1 ? "node" : "nodes";
          return (
            <li key={entry.key}>
              <button
                type="button"
                onClick={() => onJump(entry.floorId, entry.pageIndex)}
                data-floor-id={entry.floorId}
                data-page-index={entry.pageIndex}
                data-active={isActive}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] transition-colors ${
                  isActive
                    ? "bg-[var(--accent-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
                }`}
              >
                <span
                  data-testid="floor-thumb"
                  aria-hidden="true"
                  className="flex h-10 w-8 items-center justify-center rounded-sm bg-[var(--bg-elev-1)] text-[10px] text-[var(--text-muted)] shrink-0"
                >
                  {entry.thumbnailHint}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{entry.title}</p>
                  <p className="text-[var(--text-muted)]">
                    {entry.nodeCount} {wordNode}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
