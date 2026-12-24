import { documentListCsv } from "@walkthrough/shared";
import { saveBlob } from "@/components/viewer/export-download";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import type { Walkthrough } from "./home-types";

/** "Documents 2026-12-24.csv", by the person's own day. */
export function documentListFileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `Documents ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.csv`;
}

/** Saves these rows as a CSV and gives the words that say so. */
export function saveDocumentList(rows: readonly Walkthrough[]): string {
  saveBlob(new Blob([documentListCsv([...rows])], { type: "text/csv;charset=utf-8" }), documentListFileName());
  return `Exported ${countLabel(rows.length, "document")}`;
}
