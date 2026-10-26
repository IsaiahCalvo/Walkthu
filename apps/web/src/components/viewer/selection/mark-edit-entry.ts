import {resolveTextDoubleClick} from '../survey/utils/selectModes';

// Survey useSVGInteraction: the first mouse double-click picks text; a later
// double-click edits it. A drag's trailing dblclick must never enter an editor.
export function createMarkEditEntry() {
 const pickedAt=new Map<string,number>();
 let draggedAt=Number.NEGATIVE_INFINITY,pointerType='mouse';
 return {
  pointer(kind:string){pointerType=kind||'mouse';},
  pick(id:string,alreadySelected:boolean){if(!alreadySelected)pickedAt.set(id,Date.now());},
  dragged(){draggedAt=Date.now();},
  justDragged(){return Date.now()-draggedAt<400;},
  canEditText(id:string,selected:boolean,tool:string){
   if(Date.now()-draggedAt<400)return false;
   const at=pickedAt.get(id);
   const wasSelected=selected&&(at===undefined||Date.now()-at>600);
   return resolveTextDoubleClick({tool,wasSelected,pointerType})==='edit';
  },
 };
}
