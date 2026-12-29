import type { CSSProperties } from "react";
import { categoryPictureFailed, useCategoryPicture } from "@/lib/category-picture";
import {
  DEFAULT_FILL,
  DEFAULT_RING,
  pickContrastTextColor,
  resolveNodeGlyph,
} from "./template-node-appearance";

export function NodePin({
  type,
  size = 28,
}: {
  type: {
    color: string | null;
    fill: string | null;
    textColor: string | null;
    glyph: string | null;
    iconUrl: string | null;
    name: string | null;
    iconMode?: "inset" | "fullbleed" | null;
    iconOffsetX?: number | null;
    iconOffsetY?: number | null;
    iconScale?: number | null;
  };
  size?: number;
}) {
  // Both `""` (editor state) and `null` (canonical DB value) mean
  // "explicit transparent" — render no ring / no fill in either case.
  // Only `undefined` (e.g. test fixtures that omit the field) falls
  // through to the app defaults.
  // A picture alone, with no colours, falls back to the default ring and fill
  // when the picture can't be loaded, as on the plan.
  const picture = useCategoryPicture(type.iconUrl);
  const pictureOnly = Boolean(type.iconUrl) && !picture && !type.color && !type.fill;
  const ringIsTransparent = !pictureOnly && (type.color === "" || type.color === null);
  const fillIsTransparent = !pictureOnly && (type.fill === "" || type.fill === null);
  const ring = ringIsTransparent ? null : (type.color || DEFAULT_RING);
  const fill = fillIsTransparent ? null : (type.fill || DEFAULT_FILL);
  // Glyph text color contract:
  //   - explicit value  → use it
  //   - fill transparent → auto-contrast off the ring (or default to
  //                        white when ring is also transparent)
  //   - else            → use the ring color (matches established UX)
  const text = type.textColor && !pictureOnly
    ? type.textColor
    : fillIsTransparent
      ? ring
        ? pickContrastTextColor(ring)
        : "#ffffff"
      : (ring ?? "#000000");
  const resolved = resolveNodeGlyph({
    name: type.name,
    glyph: type.glyph,
    iconSignedUrl: picture,
  });
  const isFullbleed = type.iconMode === "fullbleed" && resolved.kind === "icon";
  const offX = type.iconOffsetX ?? 0;
  const offY = type.iconOffsetY ?? 0;
  const scale = type.iconScale ?? 1;
  const iconTransform = `translate(${offX * 50}%, ${offY * 50}%) scale(${scale})`;

  // Fullbleed: the image IS the node. No circle, no clip, no border. Whatever
  // shape the upload has — a transparent-PNG camera, an arrow, a logo — that
  // is the node. We use object-contain so the full image is visible (a
  // transparent camera-shaped PNG should look like a camera, not be cropped
  // to a circle).
  if (isFullbleed) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <img
          src={resolved.url}
          onError={() => categoryPictureFailed(resolved.url)}
          alt=""
          className="h-full w-full object-contain"
          style={{ transform: iconTransform, transformOrigin: "center center" }}
          draggable={false}
        />
      </span>
    );
  }

  // White glyph on transparent fill needs a black outline so it stays
  // readable against light surfaces. -webkit-text-stroke + paint-order
  // gives a vector-crisp 1px outline (no antialiasing artifacts that
  // text-shadow produces at small font sizes). Works in Chrome / Edge /
  // Safari / Firefox 49+.
  const needsOutline = fillIsTransparent && text.toLowerCase() === "#ffffff";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-mono"
      style={{
        width: size,
        height: size,
        border: ring
          ? `${Math.max(2, size * 0.11)}px solid ${ring}`
          : "0",
        background: fill ?? "transparent",
        color: text,
        fontSize: size * 0.42,
        fontWeight: 600,
        letterSpacing: 0,
        WebkitTextStroke: needsOutline ? "1px #000" : undefined,
        paintOrder: needsOutline ? "stroke fill" : undefined,
      } as CSSProperties}
    >
      {resolved.kind === "icon" ? (
        <img
          src={resolved.url}
          onError={() => categoryPictureFailed(resolved.url)}
          alt=""
          className="h-full w-full object-cover"
          style={{ transform: iconTransform, transformOrigin: "center center" }}
          draggable={false}
        />
      ) : (
        resolved.text
      )}
    </span>
  );
}
