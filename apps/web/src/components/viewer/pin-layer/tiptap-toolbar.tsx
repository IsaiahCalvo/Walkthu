"use client";

import { useEffect, useRef, useState, type Dispatch } from "react";
import type { Editor } from "@tiptap/react";
import { isValidYoutubeUrl } from "@tiptap/extension-youtube";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import type { BulletListStyle, OrderedListStyle } from "./tiptap-list-styles";
import {
  TIPTAP_TOOLBAR_CLASS,
  TIPTAP_TOOLBAR_HEIGHT_COMPACT,
  TIPTAP_TOOLBAR_HEIGHT_FULL,
  TIPTAP_TOOLBAR_BTN_CLASS,
  TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS,
  TIPTAP_TOOLBAR_BTN_SLOT_CLASS,
  TIPTAP_TOOLBAR_DONE_BTN_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_DEFAULT_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_TABLE_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_DRAW_CLASS,
} from "./tiptap-editor-styles";

export type TipTapToolbarDensity = "compact" | "full";

// ============================================================================
// Phase 03.5-03 (D-11) — Loadout-aware toolbar.
//
// The toolbar renders one of three button rows:
//
//   - "default": prose marks (bold/italic/underline/strike/highlight) + horizontal
//                alignment (D-05 — merged into formatting cluster, no Layout tab) +
//                lists (bullet/ordered with style submenus per D-06/D-07) +
//                checklist (D-08) + insert-table (D-09) + image/video/draw slot
//                buttons (Plans 04/05/07 wire them).
//   - "table":   table cell ops — insert col/row before/after, delete col/row/table,
//                toggle header row, merge/split cells, vertical-align top/middle/bottom
//                (D-05 inside cells via CustomTableCell.verticalAlign attr) + Done.
//   - "draw":    Done-only return chrome. Per Plan 07 / PLAN-CHECK note 3, the
//                pen/highlighter/eraser + color picker + opacity slider live INSIDE
//                the canvas NodeView card (tiptap-drawing-node.tsx) — per-NodeView
//                local state is sufficient (RESEARCH A3). Plan 03's earlier
//                placeholder controls were superseded and removed from the toolbar.
//
// Auto-swap (D-11): an effect subscribes to `editor.on('selectionUpdate')` and
// dispatches TOOLBAR_LOADOUT_SET when the cursor enters/leaves a tableCell or
// tableHeader. The reducer's `bySelection: true` guard ensures auto-swap never
// overrides a user-locked loadout (e.g. Draw stays Draw even if cursor lands in
// a table). Done explicitly clears the lock + returns to default.
//
// Diagnostic seams (`[toolbar:*]`) per Phase 03.5 D-19 / feedback_debug_when_asking_test.md.
// Plan 10 strips them at phase close.
// ============================================================================

type ToolbarBtn = {
  id: string;
  label: string;        // tooltip
  ariaLabel: string;
  glyph: string;
  isActive: (e: Editor) => boolean;
  onClick: (e: Editor) => void;
};

// ----------------------------------------------------------------------------
// DEFAULT loadout — marks, alignment, lists, checklist, table-insert, slots
// ----------------------------------------------------------------------------

const BUTTON_BOLD: ToolbarBtn = {
  id: "bold",
  label: "Bold",
  ariaLabel: "Toggle bold",
  glyph: "B",
  isActive: (e) => e.isActive("bold"),
  onClick: (e) => {
    e.chain().focus().toggleBold().run();
    if (typeof window !== "undefined") console.log("[toolbar:bold]");
  },
};

const BUTTON_ITALIC: ToolbarBtn = {
  id: "italic",
  label: "Italic",
  ariaLabel: "Toggle italic",
  glyph: "I",
  isActive: (e) => e.isActive("italic"),
  onClick: (e) => {
    e.chain().focus().toggleItalic().run();
    if (typeof window !== "undefined") console.log("[toolbar:italic]");
  },
};

const BUTTON_UNDERLINE: ToolbarBtn = {
  id: "underline",
  label: "Underline",
  ariaLabel: "Toggle underline",
  glyph: "U",
  isActive: (e) => e.isActive("underline"),
  onClick: (e) => {
    e.chain().focus().toggleUnderline().run();
    if (typeof window !== "undefined") console.log("[toolbar:underline]");
  },
};

const BUTTON_STRIKE: ToolbarBtn = {
  id: "strike",
  label: "Strikethrough",
  ariaLabel: "Toggle strikethrough",
  glyph: "S",
  isActive: (e) => e.isActive("strike"),
  onClick: (e) => {
    e.chain().focus().toggleStrike().run();
    if (typeof window !== "undefined") console.log("[toolbar:strike]");
  },
};

const BUTTON_HIGHLIGHT: ToolbarBtn = {
  id: "highlight",
  label: "Highlight",
  ariaLabel: "Toggle highlight",
  glyph: "H",
  isActive: (e) => e.isActive("highlight"),
  onClick: (e) => {
    e.chain().focus().toggleHighlight().run();
    if (typeof window !== "undefined") console.log("[toolbar:highlight]");
  },
};

const BUTTON_ALIGN_LEFT: ToolbarBtn = {
  id: "align-left",
  label: "Align left",
  ariaLabel: "Align text left",
  glyph: "⬱",
  isActive: (e) => e.isActive({ textAlign: "left" }),
  onClick: (e) => {
    e.chain().focus().setTextAlign("left").run();
    if (typeof window !== "undefined") console.log("[toolbar:align-left]");
  },
};

const BUTTON_ALIGN_CENTER: ToolbarBtn = {
  id: "align-center",
  label: "Align center",
  ariaLabel: "Align text center",
  glyph: "≡",
  isActive: (e) => e.isActive({ textAlign: "center" }),
  onClick: (e) => {
    e.chain().focus().setTextAlign("center").run();
    if (typeof window !== "undefined") console.log("[toolbar:align-center]");
  },
};

const BUTTON_ALIGN_RIGHT: ToolbarBtn = {
  id: "align-right",
  label: "Align right",
  ariaLabel: "Align text right",
  glyph: "⬲",
  isActive: (e) => e.isActive({ textAlign: "right" }),
  onClick: (e) => {
    e.chain().focus().setTextAlign("right").run();
    if (typeof window !== "undefined") console.log("[toolbar:align-right]");
  },
};

const BUTTON_ALIGN_JUSTIFY: ToolbarBtn = {
  id: "align-justify",
  label: "Justify",
  ariaLabel: "Align text justify",
  glyph: "⬰",
  isActive: (e) => e.isActive({ textAlign: "justify" }),
  onClick: (e) => {
    e.chain().focus().setTextAlign("justify").run();
    if (typeof window !== "undefined") console.log("[toolbar:align-justify]");
  },
};

// Bullet list — toggling cycles the listStyle attr between "disc" and "dash".
// Clicking when not in a bulletList toggles ON with current default style.
function bulletListClick(e: Editor) {
  const inBullet = e.isActive("bulletList");
  if (!inBullet) {
    e.chain().focus().toggleBulletList().run();
    if (typeof window !== "undefined") console.log("[toolbar:bullet-list]", { action: "toggleOn" });
    return;
  }
  // Cycle the listStyle attribute on the active bulletList node.
  const current = (e.getAttributes("bulletList").listStyle as BulletListStyle | undefined) ?? "disc";
  const next: BulletListStyle = current === "disc" ? "dash" : "disc";
  e.chain().focus().updateAttributes("bulletList", { listStyle: next }).run();
  if (typeof window !== "undefined") console.log("[toolbar:bullet-list]", { action: "cycle", from: current, to: next });
}

const BUTTON_BULLET_LIST: ToolbarBtn = {
  id: "bullet-list",
  label: "Bullet list (click to toggle, click again to switch dot/dash)",
  ariaLabel: "Toggle bullet list",
  glyph: "•",
  isActive: (e) => e.isActive("bulletList"),
  onClick: bulletListClick,
};

// Ordered list — cycle through 1 / A / a / I / i.
const ORDERED_CYCLE: OrderedListStyle[] = [
  "decimal",
  "upper-alpha",
  "lower-alpha",
  "upper-roman",
  "lower-roman",
];

function orderedListClick(e: Editor) {
  const inOrdered = e.isActive("orderedList");
  if (!inOrdered) {
    e.chain().focus().toggleOrderedList().run();
    if (typeof window !== "undefined") console.log("[toolbar:ordered-list]", { action: "toggleOn" });
    return;
  }
  const current = (e.getAttributes("orderedList").listStyle as OrderedListStyle | undefined) ?? "decimal";
  const idx = ORDERED_CYCLE.indexOf(current);
  const next = ORDERED_CYCLE[(idx + 1) % ORDERED_CYCLE.length];
  e.chain().focus().updateAttributes("orderedList", { listStyle: next }).run();
  if (typeof window !== "undefined") console.log("[toolbar:ordered-list]", { action: "cycle", from: current, to: next });
}

const BUTTON_ORDERED_LIST: ToolbarBtn = {
  id: "ordered-list",
  label: "Numbered list (click to toggle, click again to cycle 1/A/a/I/i)",
  ariaLabel: "Toggle numbered list",
  glyph: "1.",
  isActive: (e) => e.isActive("orderedList"),
  onClick: orderedListClick,
};

const BUTTON_TASK_LIST: ToolbarBtn = {
  id: "task-list",
  label: "Checklist",
  ariaLabel: "Toggle checklist",
  glyph: "☑",
  isActive: (e) => e.isActive("taskList"),
  onClick: (e) => {
    e.chain().focus().toggleList("taskList", "taskItem").run();
    if (typeof window !== "undefined") console.log("[toolbar:task-list]");
  },
};

const BUTTON_INSERT_TABLE: ToolbarBtn = {
  id: "insert-table",
  label: "Insert table",
  ariaLabel: "Insert 3x3 table",
  glyph: "⊞",
  isActive: () => false,
  onClick: (e) => {
    e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    if (typeof window !== "undefined") console.log("[toolbar:insert-table]");
  },
};

// Default loadout — full density: every button.
// Plan 03 spec: density=compact renders a reduced subset suited to the
// stage-2 popup notes section. RESEARCH lets us pick that subset; per the
// plan: bold/italic/underline + bullet + insert-table + image + done.
const DEFAULT_FULL_BUTTONS: ToolbarBtn[] = [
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

// 03.5-09 polish: popup compact density is text-only — bold/italic/underline/
// strikethrough + bullet/numbered list. No table, image, video, drawing,
// highlight, checklist, or alignment. The user must expand into the per-node
// sidebar (or global drawer) to access richer features. Per-spec UX: popup
// stays minimal so it doesn't outgrow its compact card footprint.
const DEFAULT_COMPACT_BUTTONS: ToolbarBtn[] = [
  BUTTON_BOLD,
  BUTTON_ITALIC,
  BUTTON_UNDERLINE,
  BUTTON_STRIKE,
  BUTTON_BULLET_LIST,
  BUTTON_ORDERED_LIST,
];

// ----------------------------------------------------------------------------
// TABLE loadout — cell ops + vertical-align (D-09 + D-05) + Done
// ----------------------------------------------------------------------------

const TABLE_BUTTONS: ToolbarBtn[] = [
  {
    id: "table-add-col-before",
    label: "Insert column before",
    ariaLabel: "Insert column before",
    glyph: "⇤+",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().addColumnBefore().run();
      if (typeof window !== "undefined") console.log("[toolbar:add-col-before]");
    },
  },
  {
    id: "table-add-col-after",
    label: "Insert column after",
    ariaLabel: "Insert column after",
    glyph: "+⇥",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().addColumnAfter().run();
      if (typeof window !== "undefined") console.log("[toolbar:add-col-after]");
    },
  },
  {
    id: "table-add-row-above",
    label: "Insert row above",
    ariaLabel: "Insert row above",
    glyph: "⤒+",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().addRowBefore().run();
      if (typeof window !== "undefined") console.log("[toolbar:add-row-above]");
    },
  },
  {
    id: "table-add-row-below",
    label: "Insert row below",
    ariaLabel: "Insert row below",
    glyph: "+⤓",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().addRowAfter().run();
      if (typeof window !== "undefined") console.log("[toolbar:add-row-below]");
    },
  },
  {
    id: "table-del-col",
    label: "Delete column",
    ariaLabel: "Delete column",
    glyph: "−|",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().deleteColumn().run();
      if (typeof window !== "undefined") console.log("[toolbar:del-col]");
    },
  },
  {
    id: "table-del-row",
    label: "Delete row",
    ariaLabel: "Delete row",
    glyph: "−–",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().deleteRow().run();
      if (typeof window !== "undefined") console.log("[toolbar:del-row]");
    },
  },
  {
    id: "table-del-table",
    label: "Delete table",
    ariaLabel: "Delete table",
    glyph: "✕⊞",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().deleteTable().run();
      if (typeof window !== "undefined") console.log("[toolbar:del-table]");
    },
  },
  {
    id: "table-toggle-header",
    label: "Toggle header row",
    ariaLabel: "Toggle header row",
    glyph: "⊤",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().toggleHeaderRow().run();
      if (typeof window !== "undefined") console.log("[toolbar:toggle-header-row]");
    },
  },
  {
    id: "table-merge",
    label: "Merge cells",
    ariaLabel: "Merge cells",
    glyph: "⇆",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().mergeCells().run();
      if (typeof window !== "undefined") console.log("[toolbar:merge-cells]");
    },
  },
  {
    id: "table-split",
    label: "Split cell",
    ariaLabel: "Split cell",
    glyph: "⇄",
    isActive: () => false,
    onClick: (e) => {
      e.chain().focus().splitCell().run();
      if (typeof window !== "undefined") console.log("[toolbar:split-cell]");
    },
  },
  // D-05: vertical-align top / middle / bottom — only meaningful inside table cells.
  // Implemented via CustomTableCell.verticalAlign attribute (tiptap-table-styles.ts).
  {
    id: "table-valign-top",
    label: "Vertical align top",
    ariaLabel: "Vertical align top",
    glyph: "⊤",
    isActive: (e) => e.getAttributes("tableCell").verticalAlign === "top",
    onClick: (e) => {
      e.chain().focus().updateAttributes("tableCell", { verticalAlign: "top" }).run();
      if (typeof window !== "undefined") console.log("[toolbar:valign-top]");
    },
  },
  {
    id: "table-valign-middle",
    label: "Vertical align middle",
    ariaLabel: "Vertical align middle",
    glyph: "⊟",
    isActive: (e) => e.getAttributes("tableCell").verticalAlign === "middle",
    onClick: (e) => {
      e.chain().focus().updateAttributes("tableCell", { verticalAlign: "middle" }).run();
      if (typeof window !== "undefined") console.log("[toolbar:valign-middle]");
    },
  },
  {
    id: "table-valign-bottom",
    label: "Vertical align bottom",
    ariaLabel: "Vertical align bottom",
    glyph: "⊥",
    isActive: (e) => e.getAttributes("tableCell").verticalAlign === "bottom",
    onClick: (e) => {
      e.chain().focus().updateAttributes("tableCell", { verticalAlign: "bottom" }).run();
      if (typeof window !== "undefined") console.log("[toolbar:valign-bottom]");
    },
  },
];

// ----------------------------------------------------------------------------
// Public component
// ----------------------------------------------------------------------------

export type TipTapToolbarProps = {
  editor: Editor;
  density: TipTapToolbarDensity;
  loadout: ToolbarLoadout;
  loadoutLockedByUser: boolean;
  // Optional so existing call sites that haven't been updated to thread the
  // reducer compile cleanly. When omitted, the toolbar runs in legacy mode
  // (default loadout, no auto-swap). Plan 04+ may add new callers.
  dispatch?: Dispatch<PinLayerAction>;
  // Phase 03.5-04 (D-14): when provided, the toolbar renders the image
  // button and triggers a hidden file input on click; on selection, calls
  // imageUploadHandler with the chosen files. When omitted (notes-drawer
  // — walkthrough-scoped, no nodeId), the image button is HIDDEN entirely
  // (conditional render, not just disabled — see PLAN-CHECK note 4 + plan
  // Task 3 step 3 / drawer "comment 4" + RESEARCH Risk #2).
  imageUploadHandler?: import("./tiptap-image-upload").ImageUploadHandler;
};

export function TipTapToolbar({
  editor,
  density,
  loadout,
  loadoutLockedByUser,
  dispatch,
  imageUploadHandler,
}: TipTapToolbarProps) {
  // Hidden <input type="file"> the image button triggers via .click(). Lives
  // here (not in the parent) so the click → input pair stays inside the
  // toolbar's render tree and unmounts cleanly when the loadout swaps.
  const imageFileInputRef = useRef<HTMLInputElement>(null);

  // Plan 03.5-05 (D-10) — video URL prompt popover. Click toolbar video button
  // toggles `videoPopoverOpen`; popover holds a single <input type="url"> +
  // Insert/Cancel buttons. Validation uses `isValidYoutubeUrl` exported by
  // @tiptap/extension-youtube — same regex the extension's pasteHandler uses,
  // so a user pasting any URL the extension would accept is also accepted here.
  // On Insert, calls `editor.chain().focus().setYoutubeVideo({ src }).run()`.
  // On invalid input, shows an inline error string in the popover (no toast yet
  // per plan). The popover is rendered absolutely positioned beneath its
  // trigger button — kept simple per Phase 03.5 "Discretion" allowances.
  const [videoPopoverOpen, setVideoPopoverOpen] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoUrlInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus the URL input when the popover opens. Without this the user
  // would have to click into the input after clicking the toolbar button.
  useEffect(() => {
    if (videoPopoverOpen) {
      videoUrlInputRef.current?.focus();
    }
  }, [videoPopoverOpen]);

  function handleVideoInsert() {
    const url = videoUrl.trim();
    if (!isValidYoutubeUrl(url)) {
      setVideoError("Please paste a valid YouTube URL.");
      if (typeof window !== "undefined") {
        console.log("[tiptap:video-insert]", { url, ok: false });
      }
      return;
    }
    const ok = editor.chain().focus().setYoutubeVideo({ src: url }).run();
    if (typeof window !== "undefined") {
      console.log("[tiptap:video-insert]", { url, ok });
    }
    if (!ok) {
      setVideoError("Could not insert video. Try a different URL.");
      return;
    }
    setVideoPopoverOpen(false);
    setVideoUrl("");
    setVideoError(null);
  }

  function handleVideoCancel() {
    setVideoPopoverOpen(false);
    setVideoUrl("");
    setVideoError(null);
  }

  // ── Auto-swap effect (RESEARCH §D, Pattern 3) ────────────────────────────
  // When the cursor enters a tableCell/tableHeader, dispatch TOOLBAR_LOADOUT_SET
  // with bySelection=true. When the cursor leaves a cell while in the auto-swapped
  // Table loadout AND the user hasn't locked the loadout (Draw click), return to
  // Default. The reducer's bySelection guard ensures we never override a user lock.
  useEffect(() => {
    if (!editor || !dispatch) return;
    const handler = () => {
      if (editor.isDestroyed) return;
      const inTable = editor.isActive("tableCell") || editor.isActive("tableHeader");
      if (inTable && loadout !== "table") {
        dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "table", bySelection: true });
        if (typeof window !== "undefined") console.log("[toolbar:auto-swap]", { from: loadout, to: "table" });
      } else if (!inTable && loadout === "table" && !loadoutLockedByUser) {
        // Cursor left a cell while auto-swap was active → return to default.
        dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "default", bySelection: true });
        if (typeof window !== "undefined") console.log("[toolbar:auto-swap]", { from: "table", to: "default" });
      }
    };
    editor.on("selectionUpdate", handler);
    return () => {
      editor.off("selectionUpdate", handler);
    };
  }, [editor, loadout, loadoutLockedByUser, dispatch]);

  const onDone = () => {
    if (!dispatch) return;
    if (typeof window !== "undefined") console.log("[toolbar:done]", { from: loadout });
    dispatch({ type: "TOOLBAR_LOADOUT_DONE" });
  };

  // Density-aware height fragment. Full density keeps the original 32px row
  // (sidebar/drawer); compact (popup) shrinks to 18px per 03.5-09 popup polish.
  const heightClass =
    density === "compact" ? TIPTAP_TOOLBAR_HEIGHT_COMPACT : TIPTAP_TOOLBAR_HEIGHT_FULL;

  // ── Render the loadout ───────────────────────────────────────────────────
  if (loadout === "table") {
    return (
      <div
        data-testid={`tiptap-toolbar-${density}`}
        data-loadout="table"
        className={`${TIPTAP_TOOLBAR_CLASS} ${heightClass} ${TIPTAP_TOOLBAR_LOADOUT_TABLE_CLASS}`.trim()}
      >
        {TABLE_BUTTONS.map((b) => renderButton(b, editor))}
        <button
          type="button"
          data-tt-tool="done"
          aria-label="Exit table toolbar"
          title="Done"
          onClick={onDone}
          className={TIPTAP_TOOLBAR_DONE_BTN_CLASS}
        >
          Done
        </button>
      </div>
    );
  }

  if (loadout === "draw") {
    // Plan 03.5-07 — Done-only Draw loadout. Plan 03's placeholder
    // pen/highlighter/eraser controls were SUPERSEDED here per PLAN-CHECK note
    // 3: tool controls (pen/highlighter/eraser + color picker + opacity slider)
    // live INSIDE the canvas NodeView card (tiptap-drawing-node.tsx), not in
    // the toolbar row. Per-NodeView local state is sufficient (RESEARCH A3),
    // so the toolbar Draw loadout reduces to a single Done button.
    return (
      <div
        data-testid={`tiptap-toolbar-${density}`}
        data-loadout="draw"
        className={`${TIPTAP_TOOLBAR_CLASS} ${heightClass} ${TIPTAP_TOOLBAR_LOADOUT_DRAW_CLASS}`.trim()}
      >
        <button
          type="button"
          data-tt-tool="done"
          aria-label="Exit draw toolbar"
          title="Done"
          onClick={onDone}
          className={TIPTAP_TOOLBAR_DONE_BTN_CLASS}
        >
          Done
        </button>
      </div>
    );
  }

  // Default loadout
  const defaultButtons = density === "compact" ? DEFAULT_COMPACT_BUTTONS : DEFAULT_FULL_BUTTONS;
  return (
    <div
      data-testid={`tiptap-toolbar-${density}`}
      data-loadout="default"
      className={`${TIPTAP_TOOLBAR_CLASS} ${heightClass} ${TIPTAP_TOOLBAR_LOADOUT_DEFAULT_CLASS}`.trim()}
    >
      {defaultButtons.map((b) => renderButton(b, editor))}
      {/* Image / Video / Draw slot buttons.
          Plan 04 wires the image button via an `imageUploadHandler` prop and
          conditionally hides it inside the notes-drawer (see PLAN-CHECK note 4).
          Plan 05 wires video. Plan 07 wires Draw — clicking Draw will dispatch
          TOOLBAR_LOADOUT_SET to "draw" as a user-locked loadout.
          For now: Video is a visually disabled placeholder; Image is wired by
          Plan 04 (hidden when imageUploadHandler is undefined — drawer);
          Draw dispatches the loadout swap so the Plan 03 manual smoke can
          verify the user-lock + Done flow without Plan 07 yet shipping the
          canvas. */}
      {/* 03.5-09 polish: image/video/draw slots ONLY render in full density.
          Compact density (popup) is text-only by spec — user must expand to
          the sidebar/drawer for rich media. */}
      {density === "full" && imageUploadHandler && (
        <>
          <button
            type="button"
            data-tiptap-slot="image"
            aria-label="Insert image"
            title="Insert image"
            onClick={() => imageFileInputRef.current?.click()}
            className={TIPTAP_TOOLBAR_BTN_CLASS}
          >
            🖼
          </button>
          <input
            ref={imageFileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              // Reset value so the same file(s) can be picked again next time.
              e.target.value = "";
              if (files.length === 0) return;
              if (typeof window !== "undefined") {
                console.log("[toolbar:image]", { count: files.length });
              }
              void imageUploadHandler(editor, files);
            }}
            className="hidden"
            aria-hidden
          />
        </>
      )}
      {/* 03.5-09 polish: video slot ONLY in full density. Compact (popup) is
          text-only; user must expand to access video insert. */}
      {density === "full" && (
      <span className="relative inline-flex">
        <button
          type="button"
          data-tiptap-slot="video"
          aria-label="Insert video"
          title="Insert video (YouTube URL)"
          aria-expanded={videoPopoverOpen}
          aria-haspopup="dialog"
          onClick={() => {
            if (typeof window !== "undefined") {
              console.log("[tiptap:video-button]", { open: !videoPopoverOpen });
            }
            setVideoError(null);
            setVideoPopoverOpen((prev) => !prev);
          }}
          className={`${TIPTAP_TOOLBAR_BTN_CLASS} ${
            videoPopoverOpen ? TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS : ""
          }`}
        >
          ▶
        </button>
        {videoPopoverOpen && (
          <div
            role="dialog"
            aria-label="Insert YouTube video"
            data-testid="tiptap-video-popover"
            className="absolute left-0 top-full z-50 mt-1 flex w-64 flex-col gap-1 rounded border border-[var(--divider-on-surface-quiet)] bg-[var(--surface-section)] p-2 shadow-lg"
          >
            <input
              ref={videoUrlInputRef}
              type="url"
              placeholder="Paste YouTube URL"
              value={videoUrl}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                if (videoError) setVideoError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleVideoInsert();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  handleVideoCancel();
                }
              }}
              className="h-7 rounded border border-[var(--divider-on-surface-quiet)] bg-[var(--surface)] px-2 text-[12px] text-[var(--text-on-surface)] outline-none focus:border-[var(--accent)]"
            />
            {videoError && (
              <span
                role="alert"
                className="text-[11px] text-[var(--accent-danger,#dc2626)]"
              >
                {videoError}
              </span>
            )}
            <div className="flex justify-end gap-1">
              <button
                type="button"
                onClick={handleVideoCancel}
                className="h-6 rounded px-2 text-[11px] text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleVideoInsert}
                className="h-6 rounded bg-[var(--accent)] px-2 text-[11px] font-semibold text-white hover:opacity-90"
              >
                Insert
              </button>
            </div>
          </div>
        )}
      </span>
      )}
      {/* 03.5-09 polish: draw slot ONLY in full density. */}
      {density === "full" && (
      <button
        type="button"
        data-tiptap-slot="draw"
        aria-label="Open draw tools"
        title="Draw"
        onClick={() => {
          if (!dispatch) return;
          if (typeof window !== "undefined") {
            console.log("[draw:button-click]", { from: loadout });
            console.log("[toolbar:draw]", { from: loadout });
          }
          // Plan 03.5-07: insert a fresh drawingCanvas node at the cursor AND
          // swap the toolbar to the Draw loadout. The canvas's own toolrow
          // owns pen/highlighter/eraser + color + opacity (per-NodeView local
          // state per RESEARCH A3); the Draw-loadout toolbar row reduces to
          // just Done.
          editor.chain().focus().insertDrawingCanvas().run();
          // bySelection omitted → user-initiated → reducer locks loadoutLockedByUser=true
          dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "draw" });
        }}
        className={dispatch ? TIPTAP_TOOLBAR_BTN_CLASS : TIPTAP_TOOLBAR_BTN_SLOT_CLASS}
        disabled={!dispatch}
      >
        ✎
      </button>
      )}
    </div>
  );
}

function renderButton(b: ToolbarBtn, editor: Editor) {
  const active = b.isActive(editor);
  return (
    <button
      key={b.id}
      type="button"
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
}

// ============================================================================
// Test-only exports — kept for the existing pin-layer.test.ts suite that locks
// the public default-loadout button shape. These mirror the live arrays used
// inside the component above. Updating live arrays MUST update these in lockstep.
// ============================================================================

/** @internal — test-only snapshot of the compact default-loadout buttons. */
export const TIPTAP_COMPACT_BUTTONS: ToolbarBtn[] = DEFAULT_COMPACT_BUTTONS;

/** @internal — test-only snapshot of the full default-loadout buttons. */
export const TIPTAP_FULL_BUTTONS: ToolbarBtn[] = DEFAULT_FULL_BUTTONS;
