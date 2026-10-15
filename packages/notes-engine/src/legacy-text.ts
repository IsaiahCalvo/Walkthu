import { Text, type BaseTextAttributes, type DeltaInsert } from "@blocksuite/store";

type LegacyTextNode = {
  content?: { type: string; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }[];
};

/** Initialize supported legacy text before its native Y.Text joins the store. */
export function legacyText(node: LegacyTextNode): Text {
  const delta: DeltaInsert[] = [];
  for (const child of node.content ?? []) {
    const insert = child.type === "hardBreak" ? "\n" : child.text ?? "";
    if (!insert) continue;
    const attributes: BaseTextAttributes = {};
    for (const mark of child.marks ?? []) {
      if (mark.type === "link" && typeof mark.attrs?.href === "string") attributes.link = mark.attrs.href;
      else if (mark.type === "bold" || mark.type === "italic" || mark.type === "underline" || mark.type === "strike" || mark.type === "code") attributes[mark.type] = true;
    }
    delta.push({ insert, attributes });
  }
  // Text.insert/applyDelta require an attached doc; the public constructor
  // accepts a delta and initializes the detached text without a transaction.
  return new Text(delta);
}
