/** MIT. Comparison-only fresh-world owner labels; raw rows are never rewritten. */
export function normalizeCausalSourceJSON(value,binding){
 const epoch=binding.epoch,options=binding.options,normalized='public-room1-streaming320-normalized-world';
 const label=text=>text===epoch||text.startsWith(epoch+':')?normalized+text.slice(epoch.length):text;
 const heldScope=[epoch,options.ownerEpoch,options.imageFrameId,options.processingImplementationSha256,options.pixelTransformId,binding.modelKey];
 const expected=JSON.stringify(heldScope),replacement=JSON.stringify(heldScope.map((field,index)=>index<3?label(field):field));
 return JSON.stringify(value,(key,current)=>{
  if(key==='scopeKey'){
   if(current!==expected)throw Error('foreign-lineage-scope-cannot-be-normalized');
   return replacement;
  }
  return typeof current==='string'?label(current):current;
 });
}
