import { ListBlockModel } from "@blocksuite/affine/model";
import type { Store } from "@blocksuite/store";

/** Keep native checklist behavior while exposing its prefix as a checkbox. */
export function installChecklistAccessibility(host:HTMLElement,getStore:()=>Store,canEdit:()=>boolean) {
  const decorate=()=>{
    const store=getStore();
    for(const prefix of host.querySelectorAll<HTMLElement>(".affine-list-block__todo-prefix")) {
      const id=prefix.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
      const model=id ? store.getBlock(id)?.model : undefined;
      if(!(model instanceof ListBlockModel) || model.props.type !== "todo")continue;
      prefix.setAttribute("role","checkbox");
      prefix.setAttribute("aria-checked",String(model.props.checked));
      prefix.setAttribute("aria-label",model.props.text.toString().trim().slice(0,200) || "Checklist item");
      prefix.setAttribute("aria-disabled",String(store.readonly));
      prefix.tabIndex=store.readonly ? -1 : 0;
    }
  };
  const activate=(event:KeyboardEvent)=>{
    if(!canEdit() || event.repeat || event.altKey || event.ctrlKey || event.metaKey || ![" ","Enter"].includes(event.key))return;
    const prefix=event.target instanceof Element ? event.target.closest<HTMLElement>(".affine-list-block__todo-prefix") : null;
    if(!prefix || !host.contains(prefix))return;
    event.preventDefault();event.stopImmediatePropagation();prefix.click();decorate();
  };
  const observer=new MutationObserver(decorate);
  observer.observe(host,{childList:true,subtree:true});
  host.addEventListener("keydown",activate,true);decorate();
  return ()=>{observer.disconnect();host.removeEventListener("keydown",activate,true);};
}
