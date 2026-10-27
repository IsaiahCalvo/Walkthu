import { EdgelessSelectedRectWidget, EDGELESS_SELECTED_RECT_WIDGET } from "@blocksuite/affine-widget-edgeless-selected-rect";
import type { BlockStdScope, WidgetComponent } from "@blocksuite/std";

/** Keep shape manipulation; Notes provides its own free-connector controls. */
export function disableNotesConnectionControls(std:BlockStdScope) {
  const styles=new Map<EdgelessSelectedRectWidget,HTMLStyleElement>();
  const configure=(widget:WidgetComponent|null) => {
    if(!(widget instanceof EdgelessSelectedRectWidget))return;
    widget.autoCompleteOff=true;
    if(styles.has(widget))return;
    // The native endpoint controls live in this widget's shadow root. Styles
    // on the outer Notes host cannot hide that duplicate set of handles.
    const style=widget.ownerDocument.createElement("style");
    style.dataset.notesConnectorPolicy="true";
    style.textContent="edgeless-connector-handle{display:none !important}:host([data-notes-callout-selected]) .affine-edgeless-selected-rect{display:none !important}";
    widget.renderRoot.append(style);
    styles.set(widget,style);
  };
  // Widget registration runs in connectedCallback, before its first render.
  // Observe replacements too so content reloads retain the same policy.
  const subscription=std.view.viewUpdated.subscribe(update=>{
    if(update.type === "widget" && update.method === "add")configure(update.view);
    if(update.type === "widget" && update.method === "delete" && update.view instanceof EdgelessSelectedRectWidget) {
      styles.get(update.view)?.remove();styles.delete(update.view);
    }
  });
  const root=std.store.root;
  if(root)configure(std.view.getWidget(EDGELESS_SELECTED_RECT_WIDGET,root.id));
  return ()=>{subscription.unsubscribe();for(const style of styles.values())style.remove();styles.clear();};
}
