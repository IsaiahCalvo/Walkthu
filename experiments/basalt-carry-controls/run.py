"""Bounded actual native replay. No estimator substitute; only aggregates enter Git."""
import argparse,hashlib,json,os,resource,signal,subprocess,sys,time,uuid
from pathlib import Path
from geometry import CASES
from generate import guards
from evaluate import audit,compare_basis

CACHE=Path('/workspace/scratch/basalt-runtime-external')
CANDIDATE_SHA='dc95f80ce50e539f76c242123d8353b38e2be1fe07ae1d11fadd36847702ace6'
def sha(path):
 h=hashlib.sha256()
 with path.open('rb')as stream:
  while block:=stream.read(1024*1024):h.update(block)
 return h.hexdigest()
def save(path,value):
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value,indent=2,allow_nan=False)+'\n');tmp.replace(path)
def execute(command,log,cap):
 before=time.monotonic()
 def file_limit():resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
 with log.open('x')as stream:
  child=subprocess.Popen(command,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=file_limit)
  try:code=child.wait(timeout=cap)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGKILL);child.wait();code=124
 return {'command':command,'exit_code':code,'wall_s':time.monotonic()-before,'log_sha256':sha(log)}
def rows(path):
 parsed=[];bad=0
 if not path.exists():return [],1
 if path.stat().st_size>32*1024*1024:raise ValueError('Individual row-file cap')
 for line in path.read_text().splitlines():
  if not line.strip():continue
  try:parsed.append(json.loads(line))
  except ValueError:bad+=1
 return parsed,bad
def reserve(root,megabytes):
 # Four bounded generator files or two native files, plus1MiB for aggregate receipts.
 if sum(p.stat().st_size for p in root.rglob('*')if p.is_file())+megabytes*1024*1024>255*1024*1024:raise ValueError('External output budget reservation')
def completion_status(integrity,controls):
 return ('failed',1)if not integrity else ('success',0)if controls else ('controls-failed',2)
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 here=Path(__file__).resolve().parent;repo=here.parents[1];external=Path(args.external).resolve()
 if external==repo or repo in external.parents:raise ValueError('External output prefix required')
 external.mkdir(parents=True,exist_ok=True);root=external/str(uuid.uuid4());root.mkdir()
 result={'format':'basalt-carry-controls-v1','state':'pending','run_id':root.name,'evidence':'actual native Basalt, ideal authored features/IMU only; no walking/device qualification','candidate_budget_s':120,'generation_budget_s':180,'cases':{},'hashes':{}}
 receipt=root/'result.json';save(receipt,result);save(external/'current.json',result)
 try:return stage(here,repo,external,root,result,receipt)
 except Exception as error:
  result['state']='failed';result['failure']=type(error).__name__+': '+str(error)[:600]
  save(receipt,result);save(external/'current.json',result)
  print(json.dumps({'run_id':root.name,'state':'failed','failure':result['failure']}));return 1

def stage(here,repo,external,root,result,receipt):
 candidate=CACHE/'authored-build/basalt_authored_estimate';calibration=CACHE/'source/data/tumvi_512_ds_calib.json';config=CACHE/'source/data/tumvi_512_config.json'
 paths={'candidate':candidate,'original_calibration':calibration,'configuration':config}
 frozen={name:sha(path)for name,path in paths.items()}
 if frozen['candidate']!=CANDIDATE_SHA:raise ValueError('Native candidate hash changed')
 prior=json.loads((repo/'experiments/basalt-runtime/authored/results/replay.json').read_text())['hashes']
 if frozen['original_calibration']!=prior['calibration']or frozen['configuration']!=prior['configuration']:raise ValueError('Shipped calibration/config pin changed')
 built=json.loads((repo/'experiments/basalt-runtime/authored/results/ready-build-outcome.json').read_text())
 if built['build_exit_code']!=0 or not built['compiled_sources_unchanged']:raise ValueError('Native build receipt failed')
 for name,digest in built['compiled_source_sha256'].items():
  if sha(Path(name))!=digest:raise ValueError('Compiled source identity changed')
 for p in sorted(here.glob('*.py'))+[here/'protocol.md']:frozen[p.name]=sha(p)
 result['hashes']=frozen;result['python']=sys.version;result['numpy']=__import__('numpy').__version__
 original=json.loads(calibration.read_text())['value0'];result['generator_guards']=guards(original);save(receipt,result);save(external/'current.json',result)
 used=0.;generated=0.;paired={};integrity=True
 for case in CASES:
  directory=root/case;directory.mkdir();record={};result['cases'][case]=record;result['phase']=case;save(receipt,result);save(external/'current.json',result)
  if generated>=180:record['failure']='generation-budget-exhausted';integrity=False;continue
  reserve(root,128)
  gen=execute([sys.executable,str(here/'generate.py'),'--calibration',str(calibration),'--case',case,'--output',str(directory)],directory/'generate.log',min(20,180-generated));generated+=gen['wall_s'];record['generation']=gen
  if gen['exit_code']!=0:integrity=False;continue
  record['generator_summary']=json.loads((directory/'generate.log').read_text());events=directory/'events.jsonl';truth=directory/'truth.jsonl';calib=directory/'calibration.json';output=directory/'output.jsonl'
  record['hashes']={name:sha(p)for name,p in [('events',events),('truth',truth),('calibration',calib)]}
  if sum(p.stat().st_size for p in root.rglob('*')if p.is_file())>256*1024*1024:raise ValueError('External output cap')
  if used>=120:record['failure']='candidate-budget-exhausted';integrity=False;continue
  reserve(root,64)
  run=execute([str(candidate),str(events),str(calib),str(config),str(output)],directory/'candidate.log',min(20,120-used));used+=run['wall_s'];record['candidate']=run
  # No truth-reader or motion function exists in that binary. Scoring begins only after exit.
  event_rows,ebad=rows(events);truth_rows,tbad=rows(truth);out_rows,obad=rows(output);record['malformed_rows']={'events':ebad,'truth':tbad,'output':obad}
  if run['exit_code']or ebad or tbad or obad:integrity=False
  try:
   aggregate,estimates=audit(case,event_rows,out_rows,truth_rows);record['aggregate']=aggregate
   if case in ['straight-yaw-roll','co-rotated-basis']:paired[case]=estimates
  except(Exception)as error:record['scoring_failure']=type(error).__name__+': '+str(error)[:160];integrity=False
  record['hashes']['output']=sha(output)if output.exists()else None
  record['inputs_unchanged']=all(sha(p)==record['hashes'][name]for name,p in [('events',events),('truth',truth),('calibration',calib)])
  integrity=integrity and record['inputs_unchanged'];save(receipt,result);save(external/'current.json',result)
 result['actual_candidate_s']=used;result['actual_generation_s']=generated;result['files_unchanged']=all(sha(p)==frozen[n]for n,p in paths.items())and all(sha(here/n)==digest for n,digest in frozen.items()if n.endswith('.py')or n=='protocol.md')
 if len(paired)==2:result['basis_pair']=compare_basis(paired['straight-yaw-roll'],paired['co-rotated-basis'])
 result['execution_integrity_ok']=integrity and result['files_unchanged']and len(result['cases'])==10
 result['all_predeclared_controls_passed']=result['execution_integrity_ok']and all(r.get('aggregate',{}).get('all_checks_passed',False)for r in result['cases'].values())and result.get('basis_pair',{}).get('passed',False)
 result['execution_complete']=True;result['state'],code=completion_status(result['execution_integrity_ok'],result['all_predeclared_controls_passed']);result['phase']='complete';result['exit_code']=code;save(receipt,result);save(external/'current.json',result)
 print(json.dumps({'run_id':root.name,'state':result['state'],'all_predeclared_controls_passed':result['all_predeclared_controls_passed'],'result_sha256':sha(receipt),'candidate_s':used,'generation_s':generated}));return code
if __name__=='__main__':raise SystemExit(main())
