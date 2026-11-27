/** Survey QuietLoading: "Opening Site plan…" without a .pdf suffix. */
export function openingLabel(name?: string, page?: number): string {
  const base = String(name ?? "")
    .trim()
    .replace(/\.pdf$/i, "")
    .trim();
  const opening = base ? `Opening ${base}` : "Opening";
  if (page && page > 0) return `${opening}, page ${page}…`;
  return `${opening}…`;
}
