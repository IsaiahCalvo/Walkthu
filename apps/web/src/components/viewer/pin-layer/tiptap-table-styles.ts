/**
 * Custom TableCell / TableHeader extensions that add a `verticalAlign`
 * attribute (D-05 — vertical alignment merged into the formatting cluster
 * inside table cells; no dedicated Layout tab).
 *
 * Phase 03.5-03 (D-11 Table loadout): the toolbar's Table loadout exposes
 * top / middle / bottom buttons that call
 *   editor.chain().focus().updateAttributes('tableCell', { verticalAlign: 'top'|'middle'|'bottom' }).run()
 * The `data-vertical-align` attribute round-trips through ProseMirror JSON
 * and drives the CSS rules in globals.css under `.ProseMirror td[data-vertical-align="..."]`.
 *
 * Why standalone (not configured via TableKit): `TableKit.configure({ tableCell: {...} })`
 * only accepts options shape — it does not let you `addAttributes`. To inject a new
 * attribute we extend the standalone TableCell/TableHeader and disable the kit's
 * bundled versions via `TableKit.configure({ tableCell: false, tableHeader: false })`.
 */

import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";

export type TableCellVerticalAlign = "top" | "middle" | "bottom";

const verticalAlignAttr = {
  verticalAlign: {
    default: "top" as TableCellVerticalAlign,
    parseHTML: (el: HTMLElement) =>
      (el.getAttribute("data-vertical-align") ?? "top") as TableCellVerticalAlign,
    renderHTML: (attrs: { verticalAlign?: TableCellVerticalAlign }) => {
      const v = attrs.verticalAlign ?? "top";
      return {
        "data-vertical-align": v,
        // Inline style is a redundant safety belt for environments without the
        // editor stylesheet (mirrors the listStyle pattern in tiptap-list-styles.ts).
        style: `vertical-align: ${v};`,
      };
    },
  },
};

export const CustomTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...verticalAlignAttr,
    };
  },
});

export const CustomTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...verticalAlignAttr,
    };
  },
});
