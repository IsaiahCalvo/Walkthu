"""MIT. Read-only metadata/pin/FD review and conditional pairlist; NEVER mutates inputs."""
from pathlib import Path
import json,os,collections,hashlib,time
H=Path(__file__).resolve().parent;d=json.loads((H/'candidate-groups.json').read_text());groups=d['groups'];candidates={(f['device'],f['inode'])for g in groups for f in g['files']};open_counts=collections.Counter();proc_checked=0;fd_stat_errors=0
for proc in Path('/proc').iterdir():
 if not proc.name.isdecimal():continue
 proc_checked+=1
 try:entries=list((proc/'fd').iterdir())
 except OSError:continue
 for p in entries:
  try:s=p.stat()
  except OSError:fd_stat_errors+=1;continue
  if(s.st_dev,s.st_ino)in candidates:open_counts[(s.st_dev,s.st_ino)]+=1
plans=[H.parents[2]/'experiments/original-flow-packaged-replay/grid32/node-kernel/negative-retirement-v2/plan.json',H.parents[2]/'experiments/original-flow-packaged-replay/grid32/node-kernel/plan.json',H.parents[2]/'experiments/original-flow-packaged-replay/grid32/runtime/plan.json']
# Actual executing checkout, not an assumed root. Plans are source metadata only.
plans=[Path('/tmp/walkthu-original-flow-packaged-replay/experiments/original-flow-packaged-replay/grid32/node-kernel/negative-retirement-v2/plan.json'),Path('/tmp/walkthu-original-flow-packaged-replay/experiments/original-flow-packaged-replay/grid32/node-kernel/plan.json'),Path('/tmp/walkthu-original-flow-packaged-replay/experiments/original-flow-packaged-replay/grid32/runtime/plan.json')]
pinrefs=collections.defaultdict(list)
for p in plans:
 for v in json.loads(p.read_text()).get('inputs',[]):
  if isinstance(v,dict)and isinstance(v.get('path'),str):pinrefs[v['path']].append({'plan':str(p),'sha256':v.get('sha256'),'bytes':v.get('bytes')})
priority=['/tmp/walkthu-basalt-frontend-pipeline-external/worker-assets-0ec541bf-2ee4-4af1-8080-82f5b12da267/','/tmp/walkthu-original-flow-packaged-replay-external/grid32-assets-0b20d6f1-0dff-429b-82a1-5cd307edc97d/']
def rank(f):return(next((i for i,p in enumerate(priority)if f['path'].startswith(p)),9),f['path'])
pairs=[];unchanged_attrs=True
for g in groups:
 byperm=collections.defaultdict(list)
 for f in g['files']:
  f['openFileDescriptorCountObserved']=open_counts[(f['device'],f['inode'])];f['knownCurrentSourcePinReferences']=pinrefs.get(f['path'],[]);f['knownAliasViaNativeIntermediatesSymlink']=f['path'].startswith('/tmp/walkthu-preserved-native-intermediates-2000/');f['futureInPlaceWriteAliasSafety']='UNKNOWN-owner-writable; no immutable/read-only guarantee'
  byperm[(f['mode'],f['uid'],f['gid'])].append(f)
 for permission,fs in byperm.items():
  fs=sorted(fs,key=rank);keeper=fs[0]
  for target in fs[1:]:
   if keeper['inode']==target['inode']or target['nlink']!=1:continue
   pairs.append({'keeper':keeper,'replacePathWithHardlinkOnlyAfterReview':target,'sha256':g['sha256'],'bytesEach':g['bytesEach'],'allocatedSavingsBytes':target['blocks512']*512,'sameDeviceModeUidGid':True,'currentlyOpenFDObserved':bool(keeper['openFileDescriptorCountObserved']or target['openFileDescriptorCountObserved']),'reviewRequired':'ALL FILES OWNER-WRITABLE. Confirm no future in-place writes, source pin inode/mtime expectations and no active users. No operation authorized by this manifest.'})
pairs.sort(key=lambda p:p['allocatedSavingsBytes'],reverse=True);selected=[];savings=0
for p in pairs:
 selected.append(p);savings+=p['allocatedSavingsBytes']
 if savings>=268435456:break
wasm=[p for p in pairs if p['keeper']['path'].endswith('.wasm')and p['replacePathWithHardlinkOnlyAfterReview']['path'].endswith('.wasm')]
summary={'sameModeUidGidConditionalAllPairSavingsBytes':sum(p['allocatedSavingsBytes']for p in pairs),'sameModeUidGidWasmOnlyConditionalSavingsBytes':sum(p['allocatedSavingsBytes']for p in wasm),'targetBytes':268435456,'selectedConditionalPairs':len(selected),'selectedConditionalSavingsBytes':savings,'allCandidateOwnerWritable':all(f['ownerWriteBit']and f['effectiveWriteAccess']for g in groups for f in g['files']),'unconditionallyProvenReadOnlySafeSavingsBytes':0,'candidateOpenFDsObserved':sum(open_counts.values()),'procEntriesMetadataOnlyChecked':proc_checked,'fdStatRacesOrDenied':fd_stat_errors,'noPrivatePIDOrFDContentRecorded':True,'modeMismatchPairsExcluded':True,'SDK_AVD_datasets_images_tracesExcluded':True,'mutationsPerformed':False,'futureWriteAliasSafety':'UNKNOWN; cannot claim hardlink independence or safe>=256MiB without parent review'}
(H/'proposed-pairs.json').write_text(json.dumps({'summary':summary,'selectedPairs':selected,'allSameModePairs':pairs,'openFDObservationScope':'instantaneous metadata only, not a live-use or future-writer guarantee','knownPinLookupScope':[str(p)for p in plans],'nativeIntermediatesAlias':'/workspace/scratch/indoor-native-apk/apps/mobile/android/app/build/intermediates -> /tmp/walkthu-preserved-native-intermediates-2000'},indent=2)+'\n');print(json.dumps(summary))
