import { SurveyIcon } from "../survey/SurveyIcon";
import type { Editor } from "@tiptap/react";
import {
  TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS,
  TIPTAP_TOOLBAR_BTN_CLASS,
} from "./tiptap-editor-styles";
import type { ToolbarBtn } from "./tiptap-toolbar-model";

const SURVEY_TEXT_ICONS: Record<string, string> = {
  bold: "bold", italic: "italic", underline: "underline", strike: "strike", highlight: "highlight",
  "align-left": "alignLeft", "align-center": "alignCenter", "align-right": "alignRight",
  "table-valign-top": "alignTop", "table-valign-middle": "alignMiddle", "table-valign-bottom": "alignBottom",
};

export function renderToolbarButton(button: ToolbarBtn, editor: Editor) {
  const active = button.isActive(editor);
  const icon = SURVEY_TEXT_ICONS[button.id];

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
      {icon ? <SurveyIcon name={icon} size={16} /> : button.glyph}
    </button>
  );
}
