"use client";

import { ColourPickerSheet, type ColourChange, type ColourChangeMeta } from "../markup-style-controls";
import type { QuickBarMark, QuickBarStylePatch } from "./selection-quick-bar";
import type { ImportedLineStyle } from "@/lib/imported-shape-line-style";

/** A picker change as the quick bar's patch: one shape for both. */
export function colourPatch<S extends ImportedLineStyle>(change: ColourChange): QuickBarStylePatch<S> {
  const patch: QuickBarStylePatch<S> = {};
  if (change.color) patch.color = change.color.toLowerCase();
  if (change.opacity !== undefined) patch.opacity = change.opacity;
  if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
  if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
  return patch;
}

/**
 * A PDF's own rectangle or ellipse, recoloured on a phone (KAL-931): the
 * phone quick bar has no colour discs and the tool bar's style row is for
 * Walkthru's own marks, so the shape's menu opens this sheet, as Survey's
 * phone mark menu opens its colour sheet. Fill and Border tabs, as the desk
 * picker shows for a shape that can be filled.
 */
export function ImportedShapeColourSheet<S extends ImportedLineStyle>({
  open,
  mark,
  onStyle,
  onClose,
}: {
  open: boolean;
  mark: QuickBarMark<S> | null | undefined;
  onStyle: (patch: QuickBarStylePatch<S>, meta?: ColourChangeMeta) => void;
  onClose: () => void;
}) {
  return (
    <ColourPickerSheet
      open={open && Boolean(mark)}
      onClose={onClose}
      title="Color"
      testId="imported-shape-colour-sheet"
      color={mark?.color ?? "#000000"}
      opacity={mark?.opacity ?? 1}
      fillColor={mark?.fillable ? mark.fillColor : undefined}
      fillOpacity={mark?.fillable ? mark.fillOpacity : undefined}
      hasFill={Boolean(mark?.fillable)}
      onChange={(change, meta) => onStyle(colourPatch<S>(change), meta)}
    />
  );
}
