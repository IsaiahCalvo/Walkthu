"""MIT. Explicit postseal admission only. No vectors/alignments/per-row traces in output."""
from pathlib import Path
import hashlib,json,sys
from adapter import load_rows
from evaluator import aggregate,rigid

def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def pin(p):
 f=Path(p['path'])
 if f.is_symlink()or not f.is_file()or f.stat().st_size!=p['bytes']or sha(f)!=p['sha256']:raise ValueError('exact-immutable-input')
def tracehash(rows):return hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()
if __name__=='__main__':
 planPath=Path(sys.argv[1]);expected=sys.argv[2];out=Path(sys.argv[3]);assert sys.argv[4]=='--admit-postseal-GT';planBytes=planPath.read_bytes();assert hashlib.sha256(planBytes).hexdigest()==expected
 p=json.loads(planBytes);assert out.is_dir()and not any(out.iterdir())
 for x in p['pins']:pin(x)
 normalized={rate:load_rows(case['rows']['path'],case['rule'])for rate,case in p['cases'].items()}
 # All source outputs are sealed/validated before any GT vector is loaded.
 pin(p['groundTruth']);truth=rigid.load_truth(p['groundTruth']['path']);result={'protocol':'walkthu-causal-solver-accuracy-post-only/v1','status':'pending','cases':{},'GTInputToEstimator':False,'physicalAccuracyQualification':None,'appHealthGateChanged':False,'alignmentSelection':'first finite initialized source pose only; no best-fit/scale/clock/lever-arm adjustment','rawSourceVectorsOrCoordinatesInOutput':False}
 for rate,samples in normalized.items():
  lag=p['cases'][rate]['lagFrames'];a=aggregate(samples,truth,lag);prefix=aggregate(samples[:101],truth,lag)
  if a['trace'][:101]!=prefix['trace']:raise ValueError('fresh101-causal-evaluator-prefix')
  common=[s for s in samples if s['source_camera_index']<=200];b=aggregate(common,truth,lag)
  result['cases'][rate]={'all201':a['summary'],'sameSourceWindow0to200':b['summary'],'fresh101PrefixExact':101,'traceSha256':tracehash(a['trace']),'prefixTraceSha256':tracehash(prefix['trace'])}
 result['status']='completed-post-only-no-pipeline-promotion';result['sourceAndInputsUnchanged']=False
 for x in p['pins']:pin(x)
 assert sha(planPath)==expected;result['sourceAndInputsUnchanged']=True;(out/'aggregate.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n');print(json.dumps({'status':result['status'],'queries':sum(v['all201']['queries']for v in result['cases'].values()),'prefixExact':sum(v['fresh101PrefixExact']for v in result['cases'].values())}))
