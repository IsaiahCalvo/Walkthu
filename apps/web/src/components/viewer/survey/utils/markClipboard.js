// Mark-only extraction of familyClipboard.js. The host supplies its canonical
// record translator and destination scope; Survey marker/callout stores stay out.
export const DUPLICATE_OFFSET_PAGE_UNITS = 16;
export function planFamilyMarkPaste(clipboard,{dx=0,dy=0,translate,newId=()=>globalThis.crypto.randomUUID(),makeOwn,applyScope,scope}={}){
 const newMarks=[];
 for(const item of clipboard?.items||[]){
  if(item.kind!=='mark')continue;
  const clone=translate(item.object,dx,dy);
  clone.id=newId();
  makeOwn(clone);
  if(scope)applyScope(clone,scope);
  newMarks.push(clone);
 }
 return newMarks;
}
