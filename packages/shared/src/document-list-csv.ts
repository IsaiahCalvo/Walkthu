type DocumentListRow = {
  name: string;
  address: string | null;
  updated_at: string;
  created_at?: string | null;
  labels?: readonly string[] | null;
  project?: { name: string } | null;
  size_bytes?: number | null;
};

function cell(value: string | null | undefined) {
  const text = value ?? "";
  const safe = /^[\t\n\r]|^\s*[=+@-]/.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

/** The person's own day, as Survey's list writes it: a spreadsheet reads it as a date. */
function day(value: string | null | undefined) {
  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** Export the displayed order, including search and sort. Never include signed thumbnail URLs. */
export function documentListCsv(documents: readonly DocumentListRow[]) {
  const rows = [
    ["File", "Labels", "Project", "Uploaded", "Last edited", "Size (bytes)", "Address"],
    ...documents.map(doc => [
      doc.name, doc.labels?.join("; "), doc.project?.name, day(doc.created_at), day(doc.updated_at), doc.size_bytes?.toString(), doc.address,
    ]),
  ];
  return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
