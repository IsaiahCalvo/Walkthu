import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

/** A direct pick replaces marks and nodes together. Marquee/lasso publish
 * their two result lists separately so a mixed selection remains intact. */
export function replaceMarkSelection(
  walkthroughId: string,
  selected:
    | { nativeIds: string[] }
    | { importedIds: string[]; pageKey: string; subtype?: string | null },
) {
  dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
    walkthroughId,
    annotationIds: "nativeIds" in selected ? selected.nativeIds : [],
    directPick: true,
  });
  dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
    walkthroughId,
    ...("importedIds" in selected
      ? {
          annotationIds: selected.importedIds,
          pageKey: selected.pageKey,
          ...(selected.subtype === undefined
            ? {}
            : { subtype: selected.subtype }),
        }
      : { annotationIds: [] }),
  });
}
