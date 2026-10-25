import type { CSSProperties } from "react";
import {ZOOM_INPUT_MIN_PERCENT,ZOOM_INPUT_MAX_PERCENT,sanitizeZoomInput} from "./survey/utils/pageNavigationMath";

export type ZoomMode = "custom" | "fit-page" | "fit-width" | "fit-height";
export type FitMode = Exclude<ZoomMode, "custom">;

export const FIT_OPTIONS: Array<{ id: FitMode; label: string }> = [
  { id: "fit-page", label: "Fit Page" },
  { id: "fit-width", label: "Fit Width" },
  { id: "fit-height", label: "Fit Height" },
];

export const MIN_ZOOM_PERCENT = ZOOM_INPUT_MIN_PERCENT;
export const MAX_ZOOM_PERCENT = ZOOM_INPUT_MAX_PERCENT;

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
  return sanitizeZoomInput(value);
}

export function normalizePageNumberInput(value: string, pageCount: number) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const numberValue = Number.parseInt(digits, 10);
  if (!Number.isFinite(numberValue)) return "";
  if (pageCount > 0 && numberValue > pageCount) return String(pageCount);
  return String(numberValue);
}

export function getRailFitMenuStyle({
  buttonRect,
  railOpen,
}: {
  buttonRect: DOMRect;
  railOpen: boolean;
}): CSSProperties {
  const menuWidth = railOpen ? buttonRect.width : 144;
  const menuHeight = 102;
  const left = railOpen ? buttonRect.left : buttonRect.left - menuWidth - 6;
  const top = railOpen
    ? buttonRect.top - menuHeight - 6
    : buttonRect.bottom - menuHeight;

  return {
    position: "fixed",
    left: Math.max(8, left),
    top: Math.max(96, top),
    width: menuWidth,
    zIndex: 1000,
  };
}
