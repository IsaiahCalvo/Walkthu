"""MIT. Only selected154–157 metadata; immutable raw file hashed, no row coordinate decoding."""
import hashlib,json,sys,time
from pathlib import Path
from project import project,summarize,need
start=time.monotonic();planPath=Path(sys.argv[1]);expected=sys.argv[2];output=Path(sys.argv[3]);need(hashlib.sha256(planPath.read_bytes()).hexdigest()==expected,'caller-plan');plan=json.loads(planPath.read_bytes());need(plan['indices']==[154,155,156,157],'fixed-neighbors-before-data');pin=plan['raw'];p=Path(pin['path']);need(p.stat().st_size==pin['bytes'],'raw-size');h=hashlib.sha256();selected=[];rows=0
with p.open('rb')as f:
 for index,line in enumerate(f):
  need(len(line)<=1048576 and line.endswith(b'\n'),'bounded-terminated-record');h.update(line);rows+=1
  if index in plan['indices']:selected.append(summarize(project(line.decode('utf8'),index)))
  need(time.monotonic()-start<20,'projection20-cap')
need(rows==601 and h.hexdigest()==pin['sha256'],'exact-full-file-hash-and-denominator');need([r['index']for r in selected]==plan['indices'],'exact-selected-indices');after=hashlib.sha256()
with p.open('rb')as f:
 for b in iter(lambda:f.read(1048576),b''):after.update(b)
need(after.hexdigest()==pin['sha256'],'raw-post-hash');need(hashlib.sha256(planPath.read_bytes()).hexdigest()==expected,'plan-post');result={'schema':'walkthu-continuity-host-metadata-projection/v1','status':'completed-selected-metadata-only','plan_sha256':expected,'raw_sha256':pin['sha256'],'rows_hashed':rows,'selected_indices':plan['indices'],'selected_metadata':selected,'poseCoordinatesDecoded':False,'residualCoordinateValuesDecoded':False,'GTRead':False,'estimatorExecuted':False,'elapsed_s':time.monotonic()-start};need(not output.exists(),'fresh-output');output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'status':result['status'],'indices':plan['indices'],'elapsed_s':result['elapsed_s']}))
