"use client";

import { useEffect, useRef } from "react";
import type { SheetEntry } from "./floor-rail-model";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_ACCENT = "var(--accent)";
const RAIL_ACCENT_BG = "var(--accent-bg)";

export type SheetThumbnailRecord = {
  src: string;
  width: number;
  height: number;
};

function SheetThumbnail({
  entry,
  thumbnail,
  onVisible,
}: {
  entry: SheetEntry;
  thumbnail: SheetThumbnailRecord | undefined;
  onVisible: (entry: SheetEntry) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver !== "function") {
      onVisible(entry);
      return;
    }
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) {
          onVisible(entry);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, onVisible]);

  const ratio =
    thumbnail?.width && thumbnail.height
      ? (thumbnail.height / thumbnail.width) * 100
      : 129;
  const imageSrc =
    entry.assetFormat === "pdf" ? thumbnail?.src : entry.signedUrl ?? undefined;

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden rounded-[2px] bg-white"
      style={{ paddingBottom: `${ratio}%` }}
    >
      {imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed/data URLs are generated at runtime.
        <img
          src={imageSrc}
          alt={entry.title}
          className="absolute inset-0 block h-full w-full object-contain"
          draggable={false}
        />
      ) : (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] text-[var(--text-muted)]">
          Loading...
        </div>
      )}
    </div>
  );
}

export function SheetsPanel({
  entries,
  activePageKey,
  thumbnails,
  onThumbnailVisible,
  onJump,
}: {
  entries: SheetEntry[];
  activePageKey: string | null;
  thumbnails: Record<string, SheetThumbnailRecord>;
  onThumbnailVisible: (entry: SheetEntry) => void;
  onJump: (floorId: string, pageIndex: number) => void;
}) {
  return (
    <div
      className="flex h-full flex-col bg-[var(--bg-chrome)]"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-[6px] app-scrollbar">
        {entries.map((entry) => {
          const isSelected = entry.key === activePageKey;
          return (
            <button
              key={entry.key}
              type="button"
              draggable
              onClick={() => onJump(entry.floorId, entry.pageIndex)}
              className="relative cursor-grab rounded-md border p-1 text-left transition-colors active:cursor-grabbing"
              style={{
                background: isSelected ? RAIL_ACCENT_BG : "transparent",
                borderColor: isSelected ? RAIL_ACCENT : "transparent",
              }}
              onMouseEnter={(event) => {
                if (!isSelected) event.currentTarget.style.background = RAIL_PANEL_BG;
              }}
              onMouseLeave={(event) => {
                if (!isSelected) event.currentTarget.style.background = "transparent";
              }}
            >
              <div className="absolute right-[6px] top-[6px] z-[1] flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-2)] text-[10px] font-semibold text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                {entry.sheetNumber}
              </div>
              <SheetThumbnail
                entry={entry}
                thumbnail={thumbnails[entry.key]}
                onVisible={onThumbnailVisible}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
