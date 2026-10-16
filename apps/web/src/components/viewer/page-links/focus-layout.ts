import type { PageSide } from "@/lib/indoor-page-links";

export type FocusRect = { x: number; y: number; width: number; height: number };
export type FocusControl = { x: number; y: number; hitSize: number; visibleSize: number };
export type FocusLayout = {
  page: FocusRect;
  controls: Record<PageSide, FocusControl>;
  picker: (FocusRect & { mode: "anchored" | "sheet"; side: PageSide }) | null;
  scale: number;
  /** Extremely small containers cannot physically hold four full 44px targets. */
  compact: boolean;
};
export type FocusLayoutInput = {
  viewportWidth: number;
  viewportHeight: number;
  pageWidth: number;
  pageHeight: number;
  selectedSide?: PageSide | null;
};

const dimension = (value: number) => Number.isFinite(value) && value > 0 ? value : 0;

/** Document-relative layout only; page linking provides no surveyed registration. */
export function getPageLinkFocusLayout({
  viewportWidth, viewportHeight, pageWidth, pageHeight, selectedSide,
}: FocusLayoutInput): FocusLayout {
  const width = dimension(viewportWidth);
  const height = dimension(viewportHeight);
  const margin = Math.min(16, width * 0.05, height * 0.05);
  const zone: FocusRect = {
    x: margin, y: margin,
    width: Math.max(0, width - margin * 2), height: Math.max(0, height - margin * 2),
  };
  let picker: FocusLayout["picker"] = null;
  if (selectedSide && width > 0 && height > 0) {
    const horizontal = selectedSide === "left" || selectedSide === "right";
    if (horizontal && width >= 840 && height >= 400) {
      const pickerWidth = Math.min(340, width * 0.35);
      const pickerHeight = Math.min(480, zone.height);
      picker = {
        x: selectedSide === "left" ? margin : width - margin - pickerWidth,
        y: (height - pickerHeight) / 2,
        width: pickerWidth, height: pickerHeight, mode: "anchored", side: selectedSide,
      };
      zone.width = Math.max(0, zone.width - pickerWidth - 16);
      if (selectedSide === "left") zone.x += pickerWidth + 16;
    } else if (!horizontal && height >= 760 && width >= 400) {
      const pickerHeight = Math.min(300, height * 0.33);
      const pickerWidth = Math.min(420, zone.width);
      picker = {
        x: (width - pickerWidth) / 2,
        y: selectedSide === "top" ? margin : height - margin - pickerHeight,
        width: pickerWidth, height: pickerHeight, mode: "anchored", side: selectedSide,
      };
      zone.height = Math.max(0, zone.height - pickerHeight - 16);
      if (selectedSide === "top") zone.y += pickerHeight + 16;
    } else {
      const pickerHeight = Math.min(320, zone.height, height * 0.42);
      picker = {
        x: margin, y: height - margin - pickerHeight,
        width: zone.width, height: pickerHeight, mode: "sheet", side: selectedSide,
      };
      zone.height = Math.max(0, zone.height - pickerHeight - Math.min(16, height * 0.025));
    }
  }
  const shortest = Math.min(zone.width, zone.height);
  const hitSize = Math.min(44, Math.max(0, (shortest - 2) / 2));
  const gap = Math.min(8, Math.max(0, (shortest - 2 - hitSize * 2) / 2));
  const clearance = hitSize + gap;
  const availableWidth = Math.max(0, zone.width - clearance * 2);
  const availableHeight = Math.max(0, zone.height - clearance * 2);
  const pw = dimension(pageWidth);
  const ph = dimension(pageHeight);
  let fittedWidth = 0;
  let fittedHeight = 0;
  let scale = 0;
  if (pw > 0 && ph > 0) {
    // Normalize first so extreme source dimensions cannot overflow the fit.
    const largest = Math.max(pw, ph);
    const normalizedWidth = pw / largest;
    const normalizedHeight = ph / largest;
    const fit = Math.min(
      normalizedWidth ? availableWidth / normalizedWidth : Infinity,
      normalizedHeight ? availableHeight / normalizedHeight : Infinity,
    );
    fittedWidth = normalizedWidth * fit;
    fittedHeight = normalizedHeight * fit;
    scale = Math.min(Number.MAX_VALUE, fit / largest);
  }
  const page = {
    x: zone.x + (zone.width - fittedWidth) / 2,
    y: zone.y + (zone.height - fittedHeight) / 2,
    width: fittedWidth, height: fittedHeight,
  };
  const centerX = page.x + page.width / 2;
  const centerY = page.y + page.height / 2;
  const offset = gap + hitSize / 2;
  const control = (x: number, y: number): FocusControl => ({
    x, y, hitSize, visibleSize: Math.min(28, hitSize),
  });
  return {
    page, picker, scale, compact: hitSize < 44,
    controls: {
      top: control(centerX, page.y - offset),
      right: control(page.x + page.width + offset, centerY),
      bottom: control(centerX, page.y + page.height + offset),
      left: control(page.x - offset, centerY),
    },
  };
}
