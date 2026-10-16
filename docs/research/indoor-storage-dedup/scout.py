"""MIT. READ-ONLY byte duplicate scout; output metadata only. No source data parsing."""
from pathlib import Path
import collections,hashlib,json,os,re,stat,time
ROOTS=[Path(x)for x in ['/tmp/walkthu-android-cloud-runtime','/tmp/walkthu-preserved-native-intermediates-2000','/tmp/walkthu-preserved-inactive-experiments-1848-v2','/tmp/walkthu-basalt-frontend-pipeline-external','/tmp/walkthu-basalt-original-native-profile-external','/tmp/walkthu-basalt-original-native-raster-480-external','/tmp/walkthu-basalt-solver-health-external','/tmp/walkthu-basalt-generic-context-external','/tmp/walkthu-original-flow-packaged-replay-external']]
OUT=Path(__file__).resolve().parent
started=time.monotonic();records=[];stats=[]
for root in ROOTS:
 count=eligible=0
 if not root.is_dir()or root.is_symlink():continue
 for directory,dirs,files in os.walk(root,followlinks=False):
  dirs[:]=[x for x in dirs if not Path(directory,x).is_symlink()]
  for name in files:
   p=Path(directory,name)
   try:s=p.lstat()
   except FileNotFoundError:continue
   if not stat.S_ISREG(s.st_mode)or s.st_size<1048576:continue
   count+=1
   if root.name=='walkthu-android-cloud-runtime':continue # SDK/AVD future writers, explicit owner exclusion.
   suffix=p.suffix.lower();binary=suffix in {'.so','.a','.o','.jar','.wasm','.dex','.ap_','.flat','.sym'}or bool(re.search(r'\.so(?:\.\d+)+$',name))or(s.st_mode&0o111 and suffix not in {'.sh','.py','.js','.mjs','.cjs','.ts'})
   if not binary:continue
   eligible+=1;records.append({'path':str(p),'root':str(root),'bytes':s.st_size,'device':s.st_dev,'inode':s.st_ino,'nlink':s.st_nlink,'blocks512':s.st_blocks,'mode':oct(stat.S_IMODE(s.st_mode)),'uid':s.st_uid,'gid':s.st_gid,'mtimeNs':s.st_mtime_ns,'ctimeNs':s.st_ctime_ns,'ownerWriteBit':bool(s.st_mode&stat.S_IWUSR),'effectiveWriteAccess':os.access(p,os.W_OK)})
 stats.append({'root':str(root),'allRegularGe1MiB':count,'eligibleGeneratedBinaryGe1MiB':eligible})
by_size=collections.defaultdict(list)
for r in records:by_size[(r['device'],r['bytes'])].append(r)
candidates=[rs for rs in by_size.values()if len({r['inode']for r in rs})>1];hashed=[];total=0
for rs in candidates:
 for r in rs:
  p=Path(r['path']);before=p.stat();h=hashlib.sha256()
  with p.open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):h.update(b)
  after=p.stat()
  if (before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_ino,after.st_size,after.st_mtime_ns):raise ValueError('concurrently changed candidate; do not propose')
  r['sha256']=h.hexdigest();hashed.append(r);total+=r['bytes']
by_hash=collections.defaultdict(list)
for r in hashed:by_hash[(r['device'],r['bytes'],r['sha256'])].append(r)
groups=[]
for (device,size,digest),rs in by_hash.items():
 unique={r['inode']for r in rs}
 if len(unique)<2:continue
 reclaimable=sorted((r for r in rs if r['nlink']==1),key=lambda r:r['path'])
 # Conservative: if keeper is single-linked, one single-linked copy must remain.
 savings=sum(r['blocks512']*512 for r in reclaimable)-(reclaimable[0]['blocks512']*512 if len(reclaimable)==len(unique)else 0)
 groups.append({'sha256':digest,'bytesEach':size,'device':device,'distinctInodes':len(unique),'singleLinkAllocatedBytesPotentiallyReclaimable':max(0,savings),'files':rs})
groups.sort(key=lambda g:g['singleLinkAllocatedBytesPotentiallyReclaimable'],reverse=True)
v=os.statvfs('/tmp');summary={'scope':'read-only generated binary metadata/hash equality; no image/trace/dataset/customer/private parsing','startedUnixTime':time.time()-(time.monotonic()-started),'elapsedSeconds':time.monotonic()-started,'minimumBytes':1048576,'scannedRoots':stats,'eligibleFiles':len(records),'sizeCollisionFilesHashed':len(hashed),'sizeCollisionBytesHashed':total,'duplicateGroups':len(groups),'potentialAllocatedSavingsBytes':sum(g['singleLinkAllocatedBytesPotentiallyReclaimable']for g in groups),'tmpFreeBytes':v.f_bavail*v.f_frsize,'SDK_AVD_excludedByOwner':True,'mutationsPerformed':False,'allPotentialSavingsAreConditionalOnWriteAliasReview':True}
(OUT/'candidate-groups.json').write_text(json.dumps({'summary':summary,'groups':groups},indent=2)+'\n');print(json.dumps(summary));print(json.dumps([{'bytesEach':g['bytesEach'],'potentialSavings':g['singleLinkAllocatedBytesPotentiallyReclaimable'],'copies':len(g['files']),'sha256':g['sha256'],'paths':[r['path']for r in g['files']]}for g in groups[:12]],indent=2))
