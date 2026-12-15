import type { LocalNode, LocalNodeType, LocalNote } from "@/storage/localDatabase";
import { compareTags } from "../capture/nodeList";

// Plain tab-separated text can be pasted into Excel offline. Keep each
// cell on one line and prevent formula execution when a sheet opens it.
function cell(value: string | null | undefined) {
  const text = (value ?? "").replace(/[\r\n\t]+/g, " ").trim();
  return /^[=+@-]/.test(text) ? "'" + text : text;
}

export function nodeListText(nodes: LocalNode[], types: LocalNodeType[], notes: LocalNote[]) {
  const categories = new Map(types.map(type => [type.id, type.name]));
  const byNode = new Map<string, string[]>();
  for (const note of notes) {
    if (note.deleted_at || !note.node_id) continue;
    const text = byNode.get(note.node_id) ?? [];
    text.push(note.text);
    byNode.set(note.node_id, text);
  }
  const rows = nodes.filter(node => !node.deleted_at).sort((a, b) =>
    (a.floor_label ?? "").localeCompare(b.floor_label ?? "")
    || a.page_index - b.page_index || compareTags(a.title, b.title));
  if (!rows.length) return "";
  return [
    ["Floor", "Page", "Tag", "Category", "Location", "Notes"],
    ...rows.map(node => [
      node.floor_label, String(node.page_index + 1), node.title,
      categories.get(node.node_type_id ?? ""), node.location, byNode.get(node.id)?.join(" • "),
    ]),
  ].map(row => row.map(cell).join("\t")).join("\n");
}
