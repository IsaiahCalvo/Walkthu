import { useMemo } from "react";
import type { CommentPerson } from "@/lib/annotation-comments";
import { resolveLayerId, type AnnotationLayerState } from "@/lib/annotation-layers";
import { OWN_AUTHOR, type AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useComments } from "../comments/comments-store";
import { useLayers } from "../layers/layers-store";
import { useViewerMode } from "../viewer-mode";
import { authorLabel, formatMarkDate } from "../properties-panel/properties-panel-model";

export type AuthorGroup = { authorId: string; label: string; marks: { at: number; date: string; layer: string }[] };
type AuthoredMark = Pick<AnnotationRecord, "authorId" | "createdAt" | "stroke">;

/**
 * The pick by who made it, as Survey's authorGroups (utils/authorChip.js): you
 * first, then by name, and the newest mark first in each.
 */
export function authorGroups(
  marks: readonly AuthoredMark[],
  { viewerId, people, layers }: { viewerId: string | null; people: readonly CommentPerson[]; layers: AnnotationLayerState | null },
): AuthorGroup[] {
  const layerNames = new Map(layers?.layers.map((layer) => [layer.id, layer.name]));
  const groups = new Map<string, AuthorGroup>();
  for (const { authorId: maker, createdAt, stroke } of marks) {
    // A mark drawn in this visit names you as OWN_AUTHOR, an older one by id.
    const authorId = (maker === OWN_AUTHOR && viewerId) || maker || "";
    let group = groups.get(authorId);
    if (!group) groups.set(authorId, (group = { authorId, label: authorLabel(authorId, viewerId, people), marks: [] }));
    group.marks.push({
      at: createdAt ? new Date(createdAt).getTime() || 0 : 0,
      date: formatMarkDate(createdAt),
      layer: layers ? layerNames.get(resolveLayerId(stroke, layers)) ?? "" : "",
    });
  }
  const list = [...groups.values()];
  for (const group of list) group.marks.sort((a, b) => b.at - a.at);
  return list.sort((a, b) =>
    a.label === "You" ? -1 : b.label === "You" ? 1 : a.label.localeCompare(b.label));
}

/** "You · Nov 15, 2026", "You" or "3 people"; empty when nobody is known. */
export function authorChipText(groups: readonly AuthorGroup[]): string {
  if (!groups.some((group) => group.authorId)) return "";
  if (groups.length > 1) return `${groups.length} people`;
  const [only] = groups;
  return only.marks.length === 1 && only.marks[0].date ? `${only.label} · ${only.marks[0].date}` : only.label;
}

/** None on a file kept on this device: with no account, Survey names nobody. */
export function useMarkAuthors(walkthroughId: string, marks: readonly AuthoredMark[]): AuthorGroup[] {
  const { deviceFile } = useViewerMode();
  const others = marks.some(({ authorId }) => authorId && authorId !== OWN_AUTHOR);
  const { people, userId } = useComments(walkthroughId, others);
  const layersOn = useWebFeatureOn("layers");
  const { layers } = useLayers(walkthroughId, layersOn);
  return useMemo(
    () => deviceFile ? [] : authorGroups(marks, { viewerId: userId, people, layers: layersOn ? layers : null }),
    [deviceFile, layers, layersOn, marks, people, userId],
  );
}
