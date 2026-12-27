type CsvComment = {
  id: string;
  threadId: string | null;
  pageNumber: number;
  authorId: string | null;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  body: string;
};
/** One row per comment, threads together. Deleted comments are left out. */
export function commentsCsv(
  comments: readonly CsvComment[],
  options?: { nameOf?: (id: string | null) => string; documentName?: string },
): string;
/** "Plan A-101 comments.csv" beside the PDF. */
export function commentsCsvFileName(pdfName: string): string;
