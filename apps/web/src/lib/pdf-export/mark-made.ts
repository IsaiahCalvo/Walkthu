import { PDFHexString, PDFName, type PDFDict } from "pdf-lib";

/**
 * Who made a mark, when, and what it is called. Acrobat and Bluebeam list
 * marks by these, as Survey's files say them (pdfAnnotationsPdfLib.js).
 */
export type MarkMade = {
  kind: string;
  by?: string;
  at?: string;
  /** The mark's version in the walk, noted for the day the file comes back (returned-marks.ts). */
  rev?: number;
};

/** People on the walk by account id, for the names in a file. */
export type MakerNames = ReadonlyMap<string, string>;

export function markMade(kind: string, record: { ownerId?: string; createdAt?: string; revision?: number }, names?: MakerNames): MarkMade {
  const by = record.ownerId ? names?.get(record.ownerId) : undefined;
  return { kind, ...(by ? { by } : {}), ...(record.createdAt ? { at: record.createdAt } : {}), ...(record.revision ? { rev: record.revision } : {}) };
}

/** D:YYYYMMDDHHmmSSZ, or null for something that is no date. */
export function pdfDate(at: string | Date): string | null {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  return `D:${date.toISOString().slice(0, 19).replace(/[-:T]/g, "")}Z`;
}

/** One change date for every mark of a file, so an edit made in another app stands out. */
export function writeMarkMade(annotation: PDFDict, made: MarkMade, writtenAt: string | null): void {
  const set = (key: string, value: string | null | undefined) => {
    if (value && !annotation.has(PDFName.of(key))) annotation.set(PDFName.of(key), PDFHexString.fromText(value));
  };
  set("Subj", made.kind);
  set("T", made.by);
  set("CreationDate", (made.at ? pdfDate(made.at) : null) ?? writtenAt);
  set("M", writtenAt);
}
