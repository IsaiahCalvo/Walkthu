import type { PointerEvent as ReactPointerEvent } from "react";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { categoryPictureFailed, useCategoryPicture } from "@/lib/category-picture";
import { useDragCursor } from "@/lib/drag-motion";
import { DEFAULT_FILL, DEFAULT_RING, getNodeDockGlyphText } from "./node-dock-model";

type DockTileProps = {
  label: string;
  nodeId?: string;
  // null/empty = explicit "transparent / no ring or fill". Distinct from
  // a hex value, so the dock can drop the border / drop the substrate.
  ringColor: string | null;
  fillColor: string | null;
  textColor?: string | null;
  iconUrl: string | null;
  iconMode?: "inset" | "fullbleed" | null;
  iconOffsetX?: number | null;
  iconOffsetY?: number | null;
  iconScale?: number | null;
  glyphText?: string;
  active: boolean;
  onClick: () => void;
  title: string;
  dragging?: boolean;
  onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

type NodeDockCategoryTileProps = {
  nodeType: NodeTypeRecord;
  selectedNodeTypeId: string | null;
  draggingId: string | null;
  onPick: (nodeType: NodeTypeRecord) => void;
  onPointerDown: (
    nodeTypeId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerEnd: () => void;
};

// YIQ luminance picker: mirrors the helper in templates-panel + pin so glyph
// color contrasts the visible chrome when fill is transparent.
function pickContrastTextColor(bgHex: string): "#000000" | "#ffffff" {
  const m = bgHex.trim().replace("#", "");
  if (m.length !== 6) return "#000000";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#000000";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}

export function NodeDockCategoryTile({
  nodeType,
  selectedNodeTypeId,
  draggingId,
  onPick,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
}: NodeDockCategoryTileProps) {
  return (
    <DockTile
      nodeId={nodeType.id}
      label={nodeType.name}
      ringColor={nodeType.color}
      fillColor={nodeType.fill_color}
      textColor={nodeType.text_color ?? null}
      iconUrl={nodeType.iconSignedUrl ?? null}
      iconMode={nodeType.icon_mode}
      iconOffsetX={nodeType.icon_offset_x}
      iconOffsetY={nodeType.icon_offset_y}
      iconScale={nodeType.icon_scale}
      glyphText={getNodeDockGlyphText(nodeType)}
      active={selectedNodeTypeId === nodeType.id}
      onClick={() => onPick(nodeType)}
      title={nodeType.name}
      dragging={draggingId === nodeType.id}
      onPointerDown={(event) => onPointerDown(nodeType.id, event)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    />
  );
}

export function DockTile({
  label,
  nodeId,
  ringColor: ownRing,
  fillColor: ownFill,
  textColor: ownText,
  iconUrl: pictureUrl,
  iconMode,
  iconOffsetX,
  iconOffsetY,
  iconScale,
  glyphText,
  active,
  onClick,
  title,
  dragging = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: DockTileProps) {
  useDragCursor(dragging);
  const iconUrl = useCategoryPicture(pictureUrl);
  // A picture alone, with no colours, falls back to the default ring and fill
  // when the picture can't be loaded, as on the plan.
  const pictureOnly = Boolean(pictureUrl) && !iconUrl && !ownRing && !ownFill;
  const ringColor = pictureOnly ? DEFAULT_RING : ownRing;
  const fillColor = pictureOnly ? DEFAULT_FILL : ownFill;
  const textColor = pictureOnly ? null : ownText;
  const isFullbleed = iconMode === "fullbleed" && Boolean(iconUrl);
  const offX = iconOffsetX ?? 0;
  const offY = iconOffsetY ?? 0;
  const scale = iconScale ?? 1;
  const iconTransform = `translate(${offX * 50}%, ${offY * 50}%) scale(${scale})`;
  // null/empty = explicit transparent. We do NOT paint a white substrate
  // when the user asked for "no fill" - they want the dock chrome behind
  // the glyph.
  const ringIsTransparent = ringColor === null || ringColor === "";
  const fillIsTransparent = fillColor === null || fillColor === "";
  const effectiveRing = ringIsTransparent ? null : ringColor;
  const effectiveFill = fillIsTransparent ? null : fillColor;
  const glyphColor = textColor
    ? textColor
    : fillIsTransparent
      ? effectiveRing
        ? pickContrastTextColor(effectiveRing)
        : "#ffffff"
      : (effectiveRing ?? "#000000");
  const needsOutline =
    fillIsTransparent &&
    typeof glyphColor === "string" &&
    glyphColor.toLowerCase() === "#ffffff";

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      title={title}
      aria-pressed={active}
      data-active={active}
      data-node-dock-node-id={nodeId}
      data-glide-key={nodeId}
      data-drag-lifted={dragging ? "" : undefined}
      className={`relative flex min-w-[44px] max-w-[92px] flex-col items-center justify-center gap-0.5 rounded-sm border border-transparent px-1.5 transition-colors ${
        dragging
          ? ""
          : active
            ? "after:absolute after:bottom-0 after:left-1 after:right-1 after:h-[2px] after:bg-[var(--accent)]"
            : "border-transparent hover:border-[var(--border-2)] hover:bg-[var(--bg-elev-1)]"
      }`}
    >
      {/* Two-layer wrapper: outer span = opaque white "paper" backdrop so a
          semi-transparent fill_color renders against white instead of the
          dock's dark chrome - matches the canvas appearance. */}
      <span
        aria-hidden="true"
        data-drag-keep-fill
        className={`relative flex h-[16px] w-[16px] flex-shrink-0 items-center justify-center ${
          isFullbleed ? "" : "overflow-hidden rounded-full"
        }`}
        style={{
          border:
            isFullbleed || !effectiveRing
              ? "0"
              : `2px solid ${effectiveRing}`,
          backgroundColor:
            isFullbleed || fillIsTransparent ? "transparent" : "#ffffff",
        }}
      >
        {!isFullbleed && effectiveFill ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full"
            style={{ backgroundColor: effectiveFill }}
          />
        ) : null}
        {iconUrl ? (
          <img
            src={iconUrl}
            onError={() => categoryPictureFailed(iconUrl)}
            alt=""
            className={
              isFullbleed
                ? "relative z-[1] h-full w-full object-contain"
                : "relative z-[1] h-full w-full object-cover"
            }
            style={{ transform: iconTransform, transformOrigin: "center center" }}
            draggable={false}
          />
        ) : glyphText ? (
          <span
            className="relative z-[1] select-none font-bold leading-none"
            style={{
              color: glyphColor,
              fontSize: "8px",
              fontFamily: '"Geist Mono", monospace',
              letterSpacing: 0,
              WebkitTextStroke: needsOutline ? "1px #000" : undefined,
              paintOrder: needsOutline ? "stroke fill" : undefined,
            }}
          >
            {glyphText.slice(0, 2)}
          </span>
        ) : null}
      </span>
      <span
        className="max-w-full truncate text-[10px] font-medium leading-3 text-[var(--text-primary)]"
        title={label}
      >
        {label}
      </span>
    </button>
  );
}
