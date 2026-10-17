import type { RefObject, ReactElement } from "react";
import type { ViewerScrollSurface } from "../use-viewer-scroll-surface";
export function SurveyViewportScrollbars(props: {
  scrollerRef: RefObject<ViewerScrollSurface | null>;
  viewportRef: RefObject<HTMLElement | null>;
  contentRef: RefObject<HTMLElement | null>;
  previewMetrics?: { viewportWidth: number; viewportHeight: number; contentWidth: number; contentHeight: number; scrollLeft: number; scrollTop: number };
  disabled?: boolean;
  onScrollbarGrab?: () => void;
}): ReactElement | null;
