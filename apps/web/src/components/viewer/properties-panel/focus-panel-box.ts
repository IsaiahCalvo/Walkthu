import { setPropertiesPanelOpen } from "./properties-panel-store";

/**
 * Edit subject and Edit note on the mark menu, as Survey's (focusPanelBox in
 * useAnnotationContextMenu.jsx): opens the Properties panel with the cursor in
 * the box. Subject takes the whole text, Note the end of what is there.
 */
export function focusPanelBox(box: "subject" | "note") {
  setPropertiesPanelOpen(true);
  const look = (tries: number) => {
    const panel = [...document.querySelectorAll<HTMLElement>('[data-testid="properties-panel"]')]
      .find((element) => !element.inert);
    const field = panel?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-props-${box}]`);
    if (field) {
      field.focus();
      if (box === "subject") field.select();
      else field.setSelectionRange(field.value.length, field.value.length);
      return;
    }
    if (tries > 0) requestAnimationFrame(() => look(tries - 1));
  };
  requestAnimationFrame(() => look(20));
}
