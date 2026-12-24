"use client";

import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { MeasureScale } from "@/lib/measure/measure-scale";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import {
  LIBRARY_PAYLOAD_MAX_BYTES,
  libraryPayloadBytes,
} from "@/vendor/survey-viewer/src/markLibrary/markLibraryModel.js";
import { markLibraryStore } from "@/vendor/survey-viewer/src/markLibrary/markLibraryStore.js";
import { thumbnailFrame } from "@/vendor/survey-viewer/src/markLibrary/markLibraryThumbnail.js";
import type { SavedItem } from "../stroke-layer/held-mark";
import type { CopiedMark } from "../stroke-layer/mark-clipboard";
import { libraryTexts } from "./library-context";
import { marksFromLibrary } from "./library-to-marks";
import { libraryPayloadFromMarks, type LibraryPayload, type PageSizePt } from "./marks-to-library";

/** How big an item lies on a page, in points, with the room its card leaves round it. */
export const savedItemSize = (item: SavedItem): { width: number; height: number } => thumbnailFrame(item.payload);

/**
 * The picked marks as a library item, for Survey's Save to library card; null,
 * with Survey's words, when nothing in them can be saved.
 */
export function savedMarks(marks: readonly AnnotationRecord[], page: PageSizePt): LibraryPayload | null {
  const made = libraryPayloadFromMarks(
    marks.map((mark) => ({ kind: mark.kind, stroke: mark.stroke })) as CopiedMark[],
    page,
  );
  if (!made) {
    showToast(
      marks.some((mark) => mark.stroke.link?.kind === "page") ? "Page links can't go in the library." : "Text highlights can't go in the library.",
      "info",
    );
    return null;
  }
  if (libraryPayloadBytes(made.payload) > LIBRARY_PAYLOAD_MAX_BYTES) {
    showToast("Those marks are too big to save (the limit is about 1 MB; large images count most).", "error");
    return null;
  }
  if (made.left > 0) showToast("Text highlights and page links can't go in the library, so they were left out.", "info");
  return made.payload;
}

/** Sets an item down with its middle at `center`, as one Undo step. */
export async function placeSavedItem(
  item: SavedItem,
  at: {
    center: { xPct: number; yPct: number };
    page: PageSizePt;
    scale: MeasureScale | null;
    pageNumber: number;
    place: (marks: CopiedMark[]) => void;
  },
): Promise<void> {
  const { marks, left } = await marksFromLibrary(item.payload, {
    point: { x: at.center.xPct * at.page.width, y: at.center.yPct * at.page.height },
    page: at.page,
    tokens: libraryTexts(),
    scale: at.scale,
    pageNumber: at.pageNumber,
  }).catch(() => ({ marks: [] as CopiedMark[], left: 0 }));
  if (marks.length === 0) {
    showToast(left > 0 ? "That item only works in Survey." : "That item can't be placed.", "error");
    return;
  }
  at.place(marks);
  markLibraryStore.markUsed(item.id);
  if (left > 0) {
    showToast(
      left === 1 ? "One mark in that item only works in Survey, so it was left out." : `${left} marks in that item only work in Survey, so they were left out.`,
      "info",
    );
  }
}
