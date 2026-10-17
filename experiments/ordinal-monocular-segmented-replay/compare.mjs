/** MIT. Comparison-only declared software scope labels; no raw row is rewritten. */
export function normalizeSegmentedJSON(value,binding){
 const {epoch,options,modelKey}=binding,normal='public-room1-segmented-causal-prefix';
 const label=s=>s===epoch||s.startsWith(epoch+':')?normal+s.slice(epoch.length):s;
 return JSON.stringify(value,(key,current)=>{
  if(key==='scopeKey'){
   const fields=JSON.parse(current),owner=fields[1],prefix=options.ownerEpoch+':mapsegment:';
   const segment=typeof owner==='string'&&owner.startsWith(prefix)?owner.slice(prefix.length):null;
   const validOwner=owner===options.ownerEpoch||segment!==null&&/^[1-9][0-9]*$/.test(segment)&&Number(segment)<601;
   if(!Array.isArray(fields)||fields.length!==6||fields[0]!==epoch||!validOwner||fields[2]!==options.imageFrameId||
    fields[3]!==options.processingImplementationSha256||fields[4]!==options.pixelTransformId||fields[5]!==modelKey)throw Error('foreign-segment-scope-cannot-normalize');
   return JSON.stringify(fields.map((v,i)=>i<3?label(v):v));
  }
  return typeof current==='string'?label(current):current;
 });
}
