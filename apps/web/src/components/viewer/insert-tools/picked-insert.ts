import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { AUDIO_NOTE_PLAY_EVENT } from "@/vendor/survey-viewer/src/utils/audioNote.js";
import { linkGoToLabel } from "@/vendor/survey-viewer/src/utils/linkTool.js";
import { linkRequests } from "./insert-requests";

/** The selection bar's buttons for one picked hyperlink. */
export function pickedLink(
  { id, stroke }: AnnotationRecord,
  walkthroughId: string,
  pageNumberOf: (pageKey: string) => number,
) {
  const { link } = stroke;
  if (!link) return undefined;
  const page = link.kind === "url" ? 0 : pageNumberOf(`${link.floorId}:${link.pageIndex}`);
  return {
    goTo: linkGoToLabel(link.kind === "url" ? link : { kind: link.kind, page }),
    // A link to a page that is gone has nowhere to go.
    onFollow: link.kind === "url" || page > 0 ? () => linkRequests.send({ walkthroughId, kind: "follow", link }) : undefined,
    onEdit: stroke.locked
      ? undefined
      : () => linkRequests.send({ walkthroughId, kind: "edit", annotationId: id, link, color: stroke.color }),
  };
}

/** The selection bar's Play for one picked audio note; it reads Stop until the clip ends. */
export function pickedAudio({ id, stroke }: AnnotationRecord, playingId: string | null) {
  if (!stroke.audio) return undefined;
  return { playing: playingId === id, onPlay: () => void window.dispatchEvent(new CustomEvent(AUDIO_NOTE_PLAY_EVENT)) };
}
