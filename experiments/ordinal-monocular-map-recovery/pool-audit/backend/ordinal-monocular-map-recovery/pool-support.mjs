/** MIT. Read-only support audit; no descriptors, world points, pose or accepted-map mutation. */
export function summarizeDistinctLandmarkSupport(views) {
  const byOld=new Map(),byCurrent=new Map();
  for(const candidates of views)for(const {leftId,rightId} of candidates){
    if(!byOld.has(leftId))byOld.set(leftId,new Set());byOld.get(leftId).add(rightId);
    if(!byCurrent.has(rightId))byCurrent.set(rightId,new Set());byCurrent.get(rightId).add(leftId);
  }
  let safe=0,oldConflicts=0,currentConflicts=0;
  for(const values of byOld.values())if(values.size>1)oldConflicts++;
  for(const values of byCurrent.values())if(values.size>1)currentConflicts++;
  for(const [old,values] of byOld)if(values.size===1){const id=[...values][0];if(byCurrent.get(id).size===1)safe++;}
  const maximumIndividual=Math.max(0,...views.map(v=>v.length));
  return Object.freeze({views:views.length,individualSupport:Object.freeze(views.map(v=>v.length)),
    rawDistinctOldLandmarks:byOld.size,conflictingOldLandmarks:oldConflicts,conflictingCurrentIds:currentConflicts,
    deduplicatedNonconflictingLandmarks:safe,maximumIndividual,
    complementarySupport:safe>maximumIndividual,reachesUnchanged24Gate:safe>=24,
    complementarySupportAtUnchanged24Gate:safe>maximumIndividual&&safe>=24,
    geometryQualified:false,pooledPoseAttempted:false});
}
