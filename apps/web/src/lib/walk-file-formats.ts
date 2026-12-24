/** The files a walk can be saved as, in Plot's words and order. */
export type WalkFileFormat = "pdf" | "pptx" | "xlsx";

export const PDF_CONTENT_TYPE = "application/pdf";
export const PPTX_FILE_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export const WALK_FILE_FORMATS: ReadonlyArray<{ value: WalkFileFormat; label: string }> = [
  { value: "pdf", label: "PDF" },
  { value: "pptx", label: "PowerPoint (.pptx)" },
  { value: "xlsx", label: "Excel (.xlsx)" },
];
