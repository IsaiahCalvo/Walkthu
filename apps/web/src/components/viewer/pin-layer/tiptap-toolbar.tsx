"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { insertAfterSelection } from "./tiptap-insert-after";
import type { Editor } from "@tiptap/react";
import { ImagePlus, Pencil } from "lucide";
import { MorphIcon } from "morphicons/react";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import {
  TIPTAP_TOOLBAR_CLASS,
  TIPTAP_TOOLBAR_HEIGHT_COMPACT,
  TIPTAP_TOOLBAR_HEIGHT_FULL,
  TIPTAP_TOOLBAR_BTN_CLASS,
  TIPTAP_TOOLBAR_BTN_SLOT_CLASS,
  TIPTAP_TOOLBAR_DONE_BTN_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_DEFAULT_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_TABLE_CLASS,
  TIPTAP_TOOLBAR_LOADOUT_DRAW_CLASS,
} from "./tiptap-editor-styles";
import { renderToolbarButton } from "./tiptap-toolbar-buttons";
import {
  DEFAULT_COMPACT_BUTTONS,
  DEFAULT_FULL_BUTTONS,
  TABLE_BUTTONS,
  type ToolbarBtn,
} from "./tiptap-toolbar-model";
import { TipTapVideoInsertButton } from "./tiptap-video-insert-button";

export type TipTapToolbarDensity = "compact" | "full";

export type TipTapToolbarProps = {
  editor: Editor;
  density: TipTapToolbarDensity;
  loadout: ToolbarLoadout;
  loadoutLockedByUser: boolean;
  dispatch?: Dispatch<PinLayerAction>;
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
  const imageFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editor || !dispatch) return;

    const handler = () => {
      if (editor.isDestroyed) return;

      const inTable = editor.isActive("tableCell") || editor.isActive("tableHeader");
      if (inTable && loadout !== "table") {
        dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "table", bySelection: true });
      } else if (!inTable && loadout === "table" && !loadoutLockedByUser) {
        dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "default", bySelection: true });
      }
    };

    editor.on("selectionUpdate", handler);
    return () => {
      editor.off("selectionUpdate", handler);
    };
  }, [editor, loadout, loadoutLockedByUser, dispatch]);

  const onDone = () => {
    if (!dispatch) return;
    dispatch({ type: "TOOLBAR_LOADOUT_DONE" });
  };

  const heightClass =
    density === "compact" ? TIPTAP_TOOLBAR_HEIGHT_COMPACT : TIPTAP_TOOLBAR_HEIGHT_FULL;

  if (loadout === "table") {
    return (
      <div
        data-testid={`tiptap-toolbar-${density}`}
        data-loadout="table"
        className={`${TIPTAP_TOOLBAR_CLASS} ${heightClass} ${TIPTAP_TOOLBAR_LOADOUT_TABLE_CLASS}`.trim()}
      >
        {TABLE_BUTTONS.map((button) => renderToolbarButton(button, editor))}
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

  const defaultButtons = density === "compact" ? DEFAULT_COMPACT_BUTTONS : DEFAULT_FULL_BUTTONS;

  return (
    <div
      data-testid={`tiptap-toolbar-${density}`}
      data-loadout="default"
      className={`${TIPTAP_TOOLBAR_CLASS} ${heightClass} ${density === "compact" ? "justify-center" : ""} ${TIPTAP_TOOLBAR_LOADOUT_DEFAULT_CLASS}`.trim()}
    >
      {defaultButtons.map((button) => renderToolbarButton(button, editor))}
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
            <MorphIcon icon={ImagePlus} size={14} strokeWidth={1.8} reducedMotion="user" />
          </button>
          <input
            ref={imageFileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length === 0) return;
              void imageUploadHandler(editor, files);
            }}
            className="hidden"
            aria-hidden
          />
        </>
      )}
      {density === "full" && <TipTapVideoInsertButton editor={editor} />}
      {density === "full" && (
        <button
          type="button"
          data-tiptap-slot="draw"
          aria-label="Open draw tools"
          title="Draw"
          onClick={() => {
            if (!dispatch) return;
            insertAfterSelection(editor, { type: "drawingCanvas" });
            dispatch({ type: "TOOLBAR_LOADOUT_SET", loadout: "draw" });
          }}
          className={dispatch ? TIPTAP_TOOLBAR_BTN_CLASS : TIPTAP_TOOLBAR_BTN_SLOT_CLASS}
          disabled={!dispatch}
        >
          <MorphIcon icon={Pencil} size={14} strokeWidth={1.8} reducedMotion="user" />
        </button>
      )}
    </div>
  );
}

/** @internal - test-only snapshot of the compact default-loadout buttons. */
export const TIPTAP_COMPACT_BUTTONS: ToolbarBtn[] = DEFAULT_COMPACT_BUTTONS;

/** @internal - test-only snapshot of the full default-loadout buttons. */
export const TIPTAP_FULL_BUTTONS: ToolbarBtn[] = DEFAULT_FULL_BUTTONS;
