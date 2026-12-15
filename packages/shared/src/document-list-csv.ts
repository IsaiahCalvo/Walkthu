type DocumentListRow = {
  name: string;
  address: string | null;
  updated_at: string;
  project?: { name: string } | null;
  size_bytes?: number | null;
};

function cell(value: string | null | undefined) {
  const text = value ?? "";
  const safe = /^[\t\n\r]|^\s*[=+@-]/.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

/** Export the displayed order, including search and sort. Never include signed thumbnail URLs. */
export function documentListCsv(documents: readonly DocumentListRow[]) {
  const rows = [
    ["File", "Project", "Last edited", "Size (bytes)", "Address"],
    ...documents.map(doc => [
      doc.name, doc.project?.name, doc.updated_at, doc.size_bytes?.toString(), doc.address,
    ]),
  ];
  return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
