import { nodeListFileName } from "@/lib/node-list-export";
import { exportBaseName } from "@/lib/pdf-export/export-choice";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActivePdfFloor } from "./use-pdf-export";

/** The name of a file for Microsoft or Google: characters they refuse become "_". */
export function officeFileName(title: string, ending: string): string {
  // eslint-disable-next-line no-control-regex -- Remove characters Office filenames cannot contain.
  return `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "Walkthrough"}${ending}`;
}

/** What each of the walk's files is called before it is made. */
export function walkFileNames(floors: ReadonlyArray<FloorRecord>, activeFloorId: string | null, title: string): Record<WalkFileFormat, string> {
  return {
    pdf: officeFileName(exportBaseName(resolveActivePdfFloor(floors, activeFloorId, title)?.fileName ?? title), ".pdf"),
    pptx: officeFileName(title, ".pptx"),
    xlsx: nodeListFileName(title).replace(/\.csv$/, ".xlsx"),
  };
}
