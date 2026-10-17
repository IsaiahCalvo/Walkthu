"""MIT. Current opaque reuse closure only, no module/PNG/IMU-vector/pose/GT execution."""
from pathlib import Path
import hashlib,json,time,os
H=Path(__file__).resolve().parent;START=time.monotonic();os.sched_setaffinity(0,{2});d=json.loads((H/'inventory.json').read_text());c=d['closedCurrentVariant'];runtime=json.loads(Path(c['runtimePlan']['path']).read_text());manifestPin=runtime['manifest'];m=json.loads(Path(manifestPin['path']).read_text());assets=Path(manifestPin['path']).parent
pins=[c['sourcePlan'],c['runtimePlan'],manifestPin,c['derivedProfiles'],*c['sourceInputs'],*c['tools'].values(),*c['producerInputs'].values(),*c['artifacts'].values(),*[x['current']for x in c['licenses']],d['cameraCsv'],d['imuCsv']]
for name,item in m['files'].items():pins.append({'path':str(assets/name),**item})
unique={x['path']:x for x in pins};total=0
for x in unique.values():
 p=Path(x['path']);h=hashlib.sha256();size=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()-START>120:raise TimeoutError('closure-source-only120')
   size+=len(b);h.update(b)
 assert size==x['bytes']and h.hexdigest()==x['sha256'],x['path'];total+=size
out={'schema':'high-detail-longer-current-reuse-closure/v1','status':'passed-current-opaque-file-identities','filesChecked':len(unique),'fileBytesHashed':total,'manifest':manifestPin,'assetFiles':m['files'],'assetBytes':m['totalAssetBytes'],'sourcePlan':c['sourcePlan'],'runtimePlan':c['runtimePlan'],'newModuleExecution':False,'scientificImageDecode':False,'IMUVectorParse':False,'poseOrGTParse':False,'seconds':time.monotonic()-START};(H/'current-closure.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({'status':out['status'],'files':len(unique),'bytesHashed':total,'seconds':out['seconds']}))
