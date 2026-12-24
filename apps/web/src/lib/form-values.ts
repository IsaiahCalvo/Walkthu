/** One filled-in form field of a PDF, as it is kept on the device and the server. */
export type FormValueRow = {
  /** The file the field is in. */
  assetId: string;
  /** The field's own number in the file, as pdf.js gives it ("12R"). */
  fieldId: string;
  fieldName: string | null;
  fieldType: string | null;
  /** Words for a text field or a list, true or false for a box. */
  value: string | boolean;
};

export const formValueKey = (row: Pick<FormValueRow, "assetId" | "fieldId">) => `${row.assetId}|${row.fieldId}`;

export function isFormValueRow(value: unknown): value is FormValueRow {
  const row = value as Partial<FormValueRow> | null;
  return (
    typeof row === "object" &&
    row !== null &&
    typeof row.assetId === "string" &&
    typeof row.fieldId === "string" &&
    (typeof row.value === "string" || typeof row.value === "boolean")
  );
}

/** `next` laid over `rows`: one row per field. */
export function mergeFormValues(rows: readonly FormValueRow[], next: readonly FormValueRow[]): FormValueRow[] {
  const merged = new Map(rows.map((row) => [formValueKey(row), row]));
  for (const row of next) merged.set(formValueKey(row), row);
  return [...merged.values()];
}
