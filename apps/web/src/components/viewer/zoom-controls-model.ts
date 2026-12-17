import type { CSSProperties } from "react";

export type ZoomMode = "custom" | "fit-page" | "fit-width" | "fit-height";
export type FitMode = Exclude<ZoomMode, "custom">;

export const FIT_OPTIONS: Array<{ id: FitMode; label: string }> = [
  { id: "fit-page", label: "Fit Page" },
  { id: "fit-width", label: "Fit Width" },
  { id: "fit-height", label: "Fit Height" },
];

// Survey's whole range (PdfjsViewerContainer MIN_SCALE 0.01, MAX_SCALE 40);
// the view itself also keeps to a quarter of fit width and 800% on a phone.
export const MIN_ZOOM_PERCENT = 1;
export const MAX_ZOOM_PERCENT = 4000;

export function getFitLabel(zoomMode: ZoomMode) {
  return FIT_OPTIONS.find((option) => option.id === zoomMode)?.label ?? "Fit Page";
}

export function getSelectedFitMode(zoomMode: ZoomMode): FitMode {
  return zoomMode === "fit-width" || zoomMode === "fit-height"
    ? zoomMode
    : "fit-page";
}

export function clampZoomPercent(value: number) {
  if (value < MIN_ZOOM_PERCENT) return MIN_ZOOM_PERCENT;
  if (value > MAX_ZOOM_PERCENT) return MAX_ZOOM_PERCENT;
  return value;
}

export function normalizeZoomPercentInput(value: string) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const nextValue = Number(digits);
  return nextValue > MAX_ZOOM_PERCENT ? String(MAX_ZOOM_PERCENT) : digits;
}

export function normalizePageNumberInput(value: string, pageCount: number) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const numberValue = Number.parseInt(digits, 10);
  if (!Number.isFinite(numberValue) || numberValue < 1) return "";
  if (pageCount > 0 && numberValue > pageCount) return String(pageCount);
  return String(numberValue);
}

export const FIT_MENU_BASE_HEIGHT = 102;

// `menuHeight` grows when the menu has extra rows (page view), so the menu
// still ends at the button and stays on screen.
export function getRailFitMenuStyle({
  buttonRect,
  railOpen,
  menuHeight = FIT_MENU_BASE_HEIGHT,
  viewportHeight,
}: {
  buttonRect: DOMRect;
  railOpen: boolean;
  menuHeight?: number;
  viewportHeight?: number;
}): CSSProperties {
  const menuWidth = railOpen ? buttonRect.width : 144;
  const left = railOpen ? buttonRect.left : buttonRect.left - menuWidth - 6;
  const top = railOpen
    ? buttonRect.top - menuHeight - 6
    : buttonRect.bottom - menuHeight;
  const lowestTop =
    viewportHeight === undefined ? top : viewportHeight - menuHeight - 8;

  return {
    position: "fixed",
    left: Math.max(8, left),
    top: Math.max(96, Math.min(top, lowestTop)),
    width: menuWidth,
    zIndex: 1000,
  };
}
