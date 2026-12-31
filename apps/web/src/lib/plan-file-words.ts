/** The words for a plan file that can't be added, the same wherever it is added. */
export const UNSUPPORTED_FILE = "That file type isn’t supported. Use a PDF, PNG, JPG, HEIC or Visio (.vsdx) file.";
export const EMPTY_FILE = "This file is empty.";
export const TOO_LARGE_FILE = "File too large. The most is 50 MB.";
export const NOT_A_PDF = "This file is not a PDF.";
export const LOCKED_PDF =
  "This PDF is locked with a password. Save a copy without the password and add that one.";
export const DAMAGED_PDF =
  "Walkthru can’t read that PDF. It may be damaged. Open it in a PDF viewer, save it again, and try that copy.";
export const UNREADABLE_VISIO =
  "Walkthru can’t read that Visio drawing. Open it in Visio, save it again as .vsdx, and try that copy.";
export const UNREADABLE_PICTURE =
  "Walkthru can’t read that picture. Save it again as a JPG and try that copy.";
/** The phone named the photo but did not give it: the picture is not at fault. */
export const PICTURE_NOT_HANDED_OVER = "Walkthru couldn’t get that photo from your device. Pick it again.";
export const pictureProblem = (error: unknown) =>
  (error as { notHandedOver?: boolean } | null)?.notHandedOver ? PICTURE_NOT_HANDED_OVER : UNREADABLE_PICTURE;
export const UNREADABLE_EXCEL =
  "Walkthru can’t read that workbook. Open it in Excel, save it again, and try that copy.";
export const LOCKED_OR_OLD_EXCEL =
  "That workbook has a password or is the old .xls kind. Save it from Excel as .xlsx with no password, and try that copy.";
/** Home takes more kinds of file than a walk that is open. */
export const UNSUPPORTED_AT_HOME =
  "That file type isn’t supported. Use a PDF, Visio, Excel (.xlsx), photo or Kal Voe job (.kvjob) file.";
const NO_PREVIEW = "Couldn’t prepare the PDF preview. Try the file again.";

/** Why a PDF could not be opened. Only an error about the file blames the file. */
export async function unreadablePdfReason(file: Blob, error: unknown): Promise<string> {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "PasswordException") return LOCKED_PDF;
  if (name !== "InvalidPDFException") return NO_PREVIEW;
  // Readers take "%PDF-" anywhere in the first 1024 bytes.
  const head = new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer());
  return head.includes("%PDF-") ? DAMAGED_PDF : NOT_A_PDF;
}

/** A reason about the file itself: trying the same file again can't help. */
export const blamesTheFile = (reason: string) => reason !== NO_PREVIEW;

/** Plan files that are not PDFs, by ending. The server opens one from OneDrive only when told its kind. */
export const OFFICE_TYPES: Record<string, string> = {
  vsdx: "application/vnd.ms-visio.drawing",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
};
export const endingOf = (name: string) => name.split(".").at(-1)!.toLowerCase();
