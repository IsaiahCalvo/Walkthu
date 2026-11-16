import type { Editor } from "@tiptap/react";
import { MorphIcon } from "morphicons/react";
import {
  TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS,
  TIPTAP_TOOLBAR_BTN_CLASS,
} from "./tiptap-editor-styles";
import type { ToolbarBtn } from "./tiptap-toolbar-model";

export function renderToolbarButton(button: ToolbarBtn, editor: Editor) {
  const active = button.isActive(editor);

  return (
    <button
      key={button.id}
      type="button"
      data-tt-tool={button.id}
      data-active={active}
      aria-label={button.ariaLabel}
      title={button.label}
      onClick={() => button.onClick(editor)}
      className={`${TIPTAP_TOOLBAR_BTN_CLASS} ${active ? TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS : ""}`}
    >
      {button.icon ? (
        <MorphIcon icon={button.icon} size={14} strokeWidth={1.8} reducedMotion="user" />
      ) : (
        button.glyph
      )}
    </button>
  );
}
