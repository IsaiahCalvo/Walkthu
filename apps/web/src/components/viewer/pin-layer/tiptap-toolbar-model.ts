import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Bold,
  Columns3,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  PanelTop,
  Rows3,
  Strikethrough,
  Table,
  TableCellsMerge,
  TableCellsSplit,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  Trash2,
  Underline,
  type IconNode,
} from "lucide";
import type { Editor } from "@tiptap/react";
import type { BulletListStyle, OrderedListStyle } from "./tiptap-list-styles";

export type ToolbarBtn = {
  id: string;
  label: string;
  ariaLabel: string;
  /** Text fallback; shown only when there is no icon. */
  glyph: string;
  icon?: IconNode;
  isActive: (editor: Editor) => boolean;
  onClick: (editor: Editor) => void;
};

const BUTTON_BOLD: ToolbarBtn = {
  id: "bold",
  label: "Bold",
  ariaLabel: "Toggle bold",
  glyph: "B",
  icon: Bold,
  isActive: (editor) => editor.isActive("bold"),
  onClick: (editor) => {
    editor.chain().focus().toggleBold().run();
  },
};

const BUTTON_ITALIC: ToolbarBtn = {
  id: "italic",
  label: "Italic",
  ariaLabel: "Toggle italic",
  glyph: "I",
  icon: Italic,
  isActive: (editor) => editor.isActive("italic"),
  onClick: (editor) => {
    editor.chain().focus().toggleItalic().run();
  },
};

const BUTTON_UNDERLINE: ToolbarBtn = {
  id: "underline",
  label: "Underline",
  ariaLabel: "Toggle underline",
  glyph: "U",
  icon: Underline,
  isActive: (editor) => editor.isActive("underline"),
  onClick: (editor) => {
    editor.chain().focus().toggleUnderline().run();
  },
};

const BUTTON_STRIKE: ToolbarBtn = {
  id: "strike",
  label: "Strikethrough",
  ariaLabel: "Toggle strikethrough",
  glyph: "S",
  icon: Strikethrough,
  isActive: (editor) => editor.isActive("strike"),
  onClick: (editor) => {
    editor.chain().focus().toggleStrike().run();
  },
};

const BUTTON_HIGHLIGHT: ToolbarBtn = {
  id: "highlight",
  label: "Highlight",
  ariaLabel: "Toggle highlight",
  glyph: "H",
  icon: Highlighter,
  isActive: (editor) => editor.isActive("highlight"),
  onClick: (editor) => {
    editor.chain().focus().toggleHighlight().run();
  },
};

const BUTTON_ALIGN_LEFT: ToolbarBtn = {
  id: "align-left",
  label: "Align left",
  ariaLabel: "Align text left",
  glyph: "⬱",
  icon: TextAlignStart,
  isActive: (editor) => editor.isActive({ textAlign: "left" }),
  onClick: (editor) => {
    editor.chain().focus().setTextAlign("left").run();
  },
};

const BUTTON_ALIGN_CENTER: ToolbarBtn = {
  id: "align-center",
  label: "Align center",
  ariaLabel: "Align text center",
  glyph: "≡",
  icon: TextAlignCenter,
  isActive: (editor) => editor.isActive({ textAlign: "center" }),
  onClick: (editor) => {
    editor.chain().focus().setTextAlign("center").run();
  },
};

const BUTTON_ALIGN_RIGHT: ToolbarBtn = {
  id: "align-right",
  label: "Align right",
  ariaLabel: "Align text right",
  glyph: "⬲",
  icon: TextAlignEnd,
  isActive: (editor) => editor.isActive({ textAlign: "right" }),
  onClick: (editor) => {
    editor.chain().focus().setTextAlign("right").run();
  },
};

const BUTTON_ALIGN_JUSTIFY: ToolbarBtn = {
  id: "align-justify",
  label: "Justify",
  ariaLabel: "Align text justify",
  glyph: "⬰",
  icon: TextAlignJustify,
  isActive: (editor) => editor.isActive({ textAlign: "justify" }),
  onClick: (editor) => {
    editor.chain().focus().setTextAlign("justify").run();
  },
};

function bulletListClick(editor: Editor) {
  const inBullet = editor.isActive("bulletList");
  if (!inBullet) {
    editor.chain().focus().toggleBulletList().run();
    return;
  }

  const current =
    (editor.getAttributes("bulletList").listStyle as BulletListStyle | undefined) ?? "disc";
  const next: BulletListStyle = current === "disc" ? "dash" : "disc";
  editor.chain().focus().updateAttributes("bulletList", { listStyle: next }).run();
}

const BUTTON_BULLET_LIST: ToolbarBtn = {
  id: "bullet-list",
  label: "Bullet list (click to toggle, click again to switch dot/dash)",
  ariaLabel: "Toggle bullet list",
  glyph: "•",
  icon: List,
  isActive: (editor) => editor.isActive("bulletList"),
  onClick: bulletListClick,
};

const ORDERED_CYCLE: OrderedListStyle[] = [
  "decimal",
  "upper-alpha",
  "lower-alpha",
  "upper-roman",
  "lower-roman",
];

function orderedListClick(editor: Editor) {
  const inOrdered = editor.isActive("orderedList");
  if (!inOrdered) {
    editor.chain().focus().toggleOrderedList().run();
    return;
  }

  const current =
    (editor.getAttributes("orderedList").listStyle as OrderedListStyle | undefined) ?? "decimal";
  const idx = ORDERED_CYCLE.indexOf(current);
  const next = ORDERED_CYCLE[(idx + 1) % ORDERED_CYCLE.length];
  editor.chain().focus().updateAttributes("orderedList", { listStyle: next }).run();
}

const BUTTON_ORDERED_LIST: ToolbarBtn = {
  id: "ordered-list",
  label: "Numbered list (click to toggle, click again to cycle 1/A/a/I/i)",
  ariaLabel: "Toggle numbered list",
  glyph: "1.",
  icon: ListOrdered,
  isActive: (editor) => editor.isActive("orderedList"),
  onClick: orderedListClick,
};

const BUTTON_TASK_LIST: ToolbarBtn = {
  id: "task-list",
  label: "Checklist",
  ariaLabel: "Toggle checklist",
  glyph: "☑",
  icon: ListTodo,
  isActive: (editor) => editor.isActive("taskList"),
  onClick: (editor) => {
    editor.chain().focus().toggleList("taskList", "taskItem").run();
  },
};

const BUTTON_INSERT_TABLE: ToolbarBtn = {
  id: "insert-table",
  label: "Insert table",
  ariaLabel: "Insert 3x3 table",
  glyph: "⊞",
  icon: Table,
  isActive: () => false,
  onClick: (editor) => {
    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  },
};

export const DEFAULT_FULL_BUTTONS: ToolbarBtn[] = [
  BUTTON_BOLD,
  BUTTON_ITALIC,
  BUTTON_UNDERLINE,
  BUTTON_STRIKE,
  BUTTON_HIGHLIGHT,
  BUTTON_ALIGN_LEFT,
  BUTTON_ALIGN_CENTER,
  BUTTON_ALIGN_RIGHT,
  BUTTON_ALIGN_JUSTIFY,
  BUTTON_BULLET_LIST,
  BUTTON_ORDERED_LIST,
  BUTTON_TASK_LIST,
  BUTTON_INSERT_TABLE,
];

export const DEFAULT_COMPACT_BUTTONS: ToolbarBtn[] = [
  BUTTON_BOLD,
  BUTTON_ITALIC,
  BUTTON_UNDERLINE,
  BUTTON_STRIKE,
  BUTTON_BULLET_LIST,
  BUTTON_ORDERED_LIST,
];

export const TABLE_BUTTONS: ToolbarBtn[] = [
  {
    id: "table-add-col-before",
    label: "Insert column before",
    ariaLabel: "Insert column before",
    glyph: "⇤+",
    icon: BetweenVerticalStart,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().addColumnBefore().run();
    },
  },
  {
    id: "table-add-col-after",
    label: "Insert column after",
    ariaLabel: "Insert column after",
    glyph: "+⇥",
    icon: BetweenVerticalEnd,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().addColumnAfter().run();
    },
  },
  {
    id: "table-add-row-above",
    label: "Insert row above",
    ariaLabel: "Insert row above",
    glyph: "⤒+",
    icon: BetweenHorizontalStart,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().addRowBefore().run();
    },
  },
  {
    id: "table-add-row-below",
    label: "Insert row below",
    ariaLabel: "Insert row below",
    glyph: "+⤓",
    icon: BetweenHorizontalEnd,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().addRowAfter().run();
    },
  },
  {
    id: "table-del-col",
    label: "Delete column",
    ariaLabel: "Delete column",
    glyph: "−|",
    icon: Columns3,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().deleteColumn().run();
    },
  },
  {
    id: "table-del-row",
    label: "Delete row",
    ariaLabel: "Delete row",
    glyph: "−–",
    icon: Rows3,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().deleteRow().run();
    },
  },
  {
    id: "table-del-table",
    label: "Delete table",
    ariaLabel: "Delete table",
    glyph: "✕⊞",
    icon: Trash2,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().deleteTable().run();
    },
  },
  {
    id: "table-toggle-header",
    label: "Toggle header row",
    ariaLabel: "Toggle header row",
    glyph: "⊤",
    icon: PanelTop,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().toggleHeaderRow().run();
    },
  },
  {
    id: "table-merge",
    label: "Merge cells",
    ariaLabel: "Merge cells",
    glyph: "⇆",
    icon: TableCellsMerge,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().mergeCells().run();
    },
  },
  {
    id: "table-split",
    label: "Split cell",
    ariaLabel: "Split cell",
    glyph: "⇄",
    icon: TableCellsSplit,
    isActive: () => false,
    onClick: (editor) => {
      editor.chain().focus().splitCell().run();
    },
  },
  {
    id: "table-valign-top",
    label: "Vertical align top",
    ariaLabel: "Vertical align top",
    glyph: "⊤",
    icon: AlignVerticalJustifyStart,
    isActive: (editor) => editor.getAttributes("tableCell").verticalAlign === "top",
    onClick: (editor) => {
      editor.chain().focus().updateAttributes("tableCell", { verticalAlign: "top" }).run();
    },
  },
  {
    id: "table-valign-middle",
    label: "Vertical align middle",
    ariaLabel: "Vertical align middle",
    glyph: "⊟",
    icon: AlignVerticalJustifyCenter,
    isActive: (editor) => editor.getAttributes("tableCell").verticalAlign === "middle",
    onClick: (editor) => {
      editor.chain().focus().updateAttributes("tableCell", { verticalAlign: "middle" }).run();
    },
  },
  {
    id: "table-valign-bottom",
    label: "Vertical align bottom",
    ariaLabel: "Vertical align bottom",
    glyph: "⊥",
    icon: AlignVerticalJustifyEnd,
    isActive: (editor) => editor.getAttributes("tableCell").verticalAlign === "bottom",
    onClick: (editor) => {
      editor.chain().focus().updateAttributes("tableCell", { verticalAlign: "bottom" }).run();
    },
  },
];
