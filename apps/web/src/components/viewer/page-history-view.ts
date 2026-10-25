import type { PageOrderReference } from "@/lib/page-order";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomMode } from "./zoom-controls";

// Page history stores data only; renderer handles and context callbacks stay live.
export type PageHistoryView = {
  activePageKey: string | null;
  transform: ViewerTransform;
  zoomMode: ZoomMode;
  selectedPageKeys: string[];
  pageOffset?: { left: number; top: number };
};

export type PageHistoryViewController = {
  capture: () => PageHistoryView;
  begin: () => void;
  restore: (
    view: PageHistoryView,
    order: PageOrderReference[],
    selection?: string[],
  ) => Promise<PageHistoryView>;
  end: () => void;
};
