import { nodeListFileName } from "@/lib/node-list-export";
import { exportBaseName, type PdfExportChoice } from "@/lib/pdf-export/export-choice";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import type { FloorRecord } from "@/lib/walkthroughs";
import { walkExportName } from "./export-plans";

/** The name of a file for Microsoft or Google: characters they refuse become "_". */
export function officeFileName(title: string, ending: string): string {
  // eslint-disable-next-line no-control-regex -- Remove characters Office filenames cannot contain.
  return `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "Walkthrough"}${ending}`;
}

/** What each of the walk's files is called before it is made. */
export function walkFileNames(floors: ReadonlyArray<FloorRecord>, title: string, choice?: PdfExportChoice): Record<WalkFileFormat, string> {
  return {
    pdf: officeFileName(exportBaseName(walkExportName(floors, title), choice), ".pdf"),
    pptx: officeFileName(title, ".pptx"),
    xlsx: nodeListFileName(title).replace(/\.csv$/, ".xlsx"),
  };
}
