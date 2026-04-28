"use client";

import type { Editor } from "@tiptap/react";
import {
  TIPTAP_TOOLBAR_CLASS,
  TIPTAP_TOOLBAR_BTN_CLASS,
  TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS,
} from "./tiptap-editor-styles";

export type TipTapToolbarDensity = "compact" | "full";

type ToolbarBtn = {
  id: string;
  label: string;        // tooltip
  ariaLabel: string;
  glyph: string;
  isActive: (e: Editor) => boolean;
  onClick: (e: Editor) => void;
};

export const TIPTAP_COMPACT_BUTTONS: ToolbarBtn[] = [
  {
    id: "bold",
    label: "Bold",
    ariaLabel: "Toggle bold",
    glyph: "B",
    isActive: (e) => e.isActive("bold"),
    onClick: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    id: "italic",
    label: "Italic",
    ariaLabel: "Toggle italic",
    glyph: "I",
    isActive: (e) => e.isActive("italic"),
    onClick: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    id: "bullet-list",
    label: "Bullet list",
    ariaLabel: "Toggle bullet list",
    glyph: "•",
    isActive: (e) => e.isActive("bulletList"),
    onClick: (e) => e.chain().focus().toggleBulletList().run(),
  },
];

export const TIPTAP_FULL_BUTTONS: ToolbarBtn[] = [
  ...TIPTAP_COMPACT_BUTTONS,
  {
    id: "ordered-list",
    label: "Numbered list",
    ariaLabel: "Toggle numbered list",
    glyph: "1.",
    isActive: (e) => e.isActive("orderedList"),
    onClick: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "align-left",
    label: "Align left",
    ariaLabel: "Align text left",
    glyph: "⬱",
    isActive: (e) => e.isActive({ textAlign: "left" }),
    onClick: (e) => e.chain().focus().setTextAlign("left").run(),
  },
  {
    id: "align-center",
    label: "Align center",
    ariaLabel: "Align text center",
    glyph: "≡",
    isActive: (e) => e.isActive({ textAlign: "center" }),
    onClick: (e) => e.chain().focus().setTextAlign("center").run(),
  },
  {
    id: "align-right",
    label: "Align right",
    ariaLabel: "Align text right",
    glyph: "⬲",
    isActive: (e) => e.isActive({ textAlign: "right" }),
    onClick: (e) => e.chain().focus().setTextAlign("right").run(),
  },
  {
    id: "undo",
    label: "Undo",
    ariaLabel: "Undo",
    glyph: "↶",
    isActive: () => false,
    onClick: (e) => e.chain().focus().undo().run(),
  },
  {
    id: "redo",
    label: "Redo",
    ariaLabel: "Redo",
    glyph: "↷",
    isActive: () => false,
    onClick: (e) => e.chain().focus().redo().run(),
  },
];

export function TipTapToolbar({
  editor,
  density,
}: {
  editor: Editor;
  density: TipTapToolbarDensity;
}) {
  const buttons = density === "compact" ? TIPTAP_COMPACT_BUTTONS : TIPTAP_FULL_BUTTONS;
  return (
    <div
      data-testid={`tiptap-toolbar-${density}`}
      className={TIPTAP_TOOLBAR_CLASS}
    >
      {buttons.map((b) => {
        const active = b.isActive(editor);
        return (
          <button
            key={b.id}
            type="button"
            data-no-drag
            data-tt-tool={b.id}
            data-active={active}
            aria-label={b.ariaLabel}
            title={b.label}
            onClick={() => b.onClick(editor)}
            className={`${TIPTAP_TOOLBAR_BTN_CLASS} ${active ? TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS : ""}`}
          >
            {b.glyph}
          </button>
        );
      })}
    </div>
  );
}
