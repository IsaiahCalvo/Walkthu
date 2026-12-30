// Types for Walkthru's door into Survey's page engine (index.js, KAL-953).
// Only the parts Walkthru uses are typed; Survey's engine accepts more.
import type { CSSProperties, ForwardRefExoticComponent, RefAttributes } from "react";

export type SurveyEngineDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<unknown>;
};

export type SurveyEnginePageChange = {
  currentPageNumber: number;
  previousPageNumber: number | null;
  pageCount: number;
};

export type SurveyEngineZoomChange = {
  zoomValue: number;
  raw: { fromPct: number; toPct: number; scale: number };
  fitMode: "fit" | "fitw" | "fith" | null;
};

export type SurveyEngineDocumentLoaded = {
  pageCount: number;
  currentPageNumber: number;
  zoomValue: number;
};

/** The page point in the middle of the view, and the zoom with the room it was taken in. */
export type SurveyEnginePlace = {
  page: number;
  x: number;
  y: number;
  fit: { scale: number; w: number; h: number };
};

/** Where a document opens. A zoom of your own has `scale`; a fit keeps the zoom it had in a room of the same size. */
export type SurveyEngineStartPlace = {
  page: number;
  x?: number;
  y?: number;
  mode: "manual" | "fitPage" | "fitWidth" | "fitHeight";
  scale?: number;
  fit?: SurveyEnginePlace["fit"];
};

export type SurveyEngineProps = {
  id?: string;
  documentSource: SurveyEngineDocument | null;
  /** Read once, when the engine mounts. */
  startPlace?: SurveyEngineStartPlace | null;
  interactionMode?: "Pan" | "TextSelection" | string;
  mobileLongPressContextMenu?: boolean;
  textSelectionLayerActive?: boolean;
  textSelectionLayerInteractive?: boolean;
  holdPagesForMarks?: boolean;
  panTextHoverSelect?: boolean;
  className?: string;
  style?: CSSProperties;
  tabActive?: boolean;
  onDocumentLoaded?: (event: SurveyEngineDocumentLoaded) => void;
  onDocumentLoadFailed?: (event: { error: unknown; message: string }) => void;
  onPageChanged?: (event: SurveyEnginePageChange) => void;
  onZoomChanged?: (event: SurveyEngineZoomChange) => void;
  onZoomPhase?: (phase: "gesture-start" | "settle", detail?: unknown) => void;
  onPanStateChange?: (panning: boolean) => void;
  onSpaceTap?: () => void;
  onPageRendered?: (event: { pageNumber: number; timestamp: number }) => void;
  onTextAvailability?: (event: unknown) => void;
  onPageContainersChange?: (
    pages: Record<number, HTMLElement>,
    meta: { reason: string; count: number },
  ) => void;
  onMountedPagesChange?: (pageNumbers: number[]) => void;
  onDocumentUnload?: () => void;
};

export type SurveyEngineFocusOptions = {
  animate?: boolean;
  leftInset?: number;
  rightInset?: number;
  topInset?: number;
  bottomInset?: number;
  zoom?: number;
  [key: string]: unknown;
};

export type SurveyEngineHandle = {
  goToPage: (pageNumber: number, options?: { smooth?: boolean; [key: string]: unknown }) => boolean;
  focusPageRect: (
    pageNumber: number,
    rect: { x: number; y: number; width: number; height: number },
    options?: SurveyEngineFocusOptions,
  ) => boolean;
  getPageCount: () => number;
  getCurrentPage: () => number;
  getPlace: () => SurveyEnginePlace | null;
  getSteppedPage: (step: number) => number | null;
  getZoomValue: () => number;
  getZoomGlideTarget: () => number | null;
  getMinimumScale: () => number;
  getMaximumScale: () => number;
  getPageContainer: (pageNumber: number) => HTMLElement | null;
  getPageContainers: () => Record<number, HTMLElement>;
  getViewerContainer: () => HTMLElement | null;
  getPageLayerContainer: () => HTMLElement | null;
  getPageOverlayHost: (pageNumber: number) => HTMLElement | null;
  magnificationModule: {
    zoomTo: (pct: number, options?: { animate?: boolean }) => void;
    fitToPage: () => void;
    fitToWidth: () => void;
    fitToHeight: () => void;
    refitAfterLayoutChange: (target: "fit" | "fitw" | "fith") => void;
    initiateMouseZoom: (x: number, y: number, pct: number) => void;
  };
  getThumbnailDataUrl: (pageNumber: number, options?: { targetWidth?: number }) => Promise<string | null>;
  readonly element: HTMLElement | null;
};

export const PdfjsViewerContainer: ForwardRefExoticComponent<
  SurveyEngineProps & RefAttributes<SurveyEngineHandle>
>;

export const LIVE_ZOOM_EVENT: "survey-pdfjs-live-zoom";
export function isLiveZoomEventForViewer(detail: unknown, viewerId: string): boolean;

export function pdfjsAssetOptions(
  pdfjsLib: { GlobalWorkerOptions?: { workerSrc?: string }; version?: string },
  baseHref?: string,
): Record<string, unknown>;

/** Names a panel that covers a side of the engine; returns the release. */
export function registerViewerSideOccluder(element: Element | null): () => void;
