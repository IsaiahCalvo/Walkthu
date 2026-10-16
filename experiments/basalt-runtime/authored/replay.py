"""Run bounded authored fixture; truth is opened only after each candidate exits."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import numpy as np
import time
from evaluate import audit


def sha(path):
 digest=hashlib.sha256()
 with path.open('rb')as source:
  while block:=source.read(1024*1024):digest.update(block)
 return digest.hexdigest()


def run(command,log,timeout):
 start=time.monotonic()
 with log.open('w')as out:
  child=subprocess.Popen(command,stdout=out,stderr=subprocess.STDOUT,start_new_session=True)
  try:code=child.wait(timeout=timeout)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGTERM)
   try:child.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
   code=124
 return {'command':command,'exit_code':code,'wall_s':time.monotonic()-start,'log_sha256':sha(log)}


def rows(path,allow_partial=False):
 if not path.exists():return [],0
 parsed=[];malformed=0
 for line in path.read_text().splitlines():
  if not line.strip():continue
  try:parsed.append(json.loads(line))
  except (ValueError,TypeError):
   if not allow_partial:raise
   malformed+=1
 return parsed,malformed


def save_result(results,path):
 good=results['files_unchanged']and len(results['cases'])==3
 for record in results['cases'].values():
  good=good and record['generation']['exit_code']==0 and record['candidate']is not None and record['candidate']['exit_code']==0 and not record.get('aggregate_failure')and record.get('malformed_output_rows',0)==0
 results['execution_integrity_ok']=bool(good)
 path.write_text(json.dumps(results,indent=2,allow_nan=False)+'\n')
 return 0 if good else 1


def require_external_prefix(here,root):
 repository=here.parents[2]
 if root==repository or repository in root.parents:raise ValueError('External data prefix required')


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 require_external_prefix(here,root)
 built=json.loads((here/'results/ready-build-outcome.json').read_text())
 if built['build_exit_code']!=0 or not built['compiled_sources_unchanged']:raise ValueError('Successful unchanged-source build required')
 for name,digest in built['compiled_source_sha256'].items():
  if sha(Path(name))!=digest:raise ValueError('Built source changed')
 paths={'generator':root/'authored-build/basalt_authored_generate','candidate':root/'authored-build/basalt_authored_estimate','calibration':root/'source/data/tumvi_512_ds_calib.json','configuration':root/'source/data/tumvi_512_config.json'}
 frozen={name:sha(path)for name,path in paths.items()}
 frozen.update({p.name:sha(p)for p in here.glob('*.py')})
 frozen['protocol.md']=sha(here/'protocol.md')
 data=root/'authored-data';data.mkdir(exist_ok=True)
 results={'python_version':sys.version,'numpy_version':np.__version__,'protocol_sha256':frozen['protocol.md'],'hashes':frozen,'candidate_budget_s':120,'source_camera_queries_per_case':121,'ground_truth_isolated':True,'cases':{}}
 used=0.0
 for mode in ['stereo','mono','empty']:
  events=data/(mode+'-events.jsonl');truth=data/(mode+'-truth.jsonl');output=data/(mode+'-output.jsonl')
  generated=run([str(paths['generator']),str(paths['calibration']),mode,str(events),str(truth)],data/(mode+'-generate.log'),20)
  record={'generation':generated,'candidate':None,'aggregate':None}
  if generated['exit_code']==0:
   record['generator_summary']=json.loads((data/(mode+'-generate.log')).read_text())
   record['input_sha256']=sha(events);record['truth_sha256']=sha(truth)
   if output.exists():output.unlink()
   if used>=120:record['candidate']={'exit_code':None,'reason':'shared-candidate-budget-exhausted'}
   else:
    candidate=run([str(paths['candidate']),str(events),str(paths['calibration']),str(paths['configuration']),str(output)],data/(mode+'-estimate.log'),120-used)
    used+=candidate['wall_s'];record['candidate']=candidate
    # Only the independent scorer opens truth, after estimator has terminated.
    output_rows,malformed=rows(output,True);truth_rows,_=rows(truth)
    record['malformed_output_rows']=malformed
    try:record['aggregate']=audit(output_rows,truth_rows,121)
    except (ValueError,KeyError,TypeError,OverflowError):record['aggregate_failure']='invalid-output-contract-no-accuracy-claim'
    record['output_sha256']=sha(output)if output.exists()else None
  results['cases'][mode]=record
  print(json.dumps({'case':mode,'generation_exit':generated['exit_code'],'candidate_exit':record['candidate']['exit_code']if record['candidate']else None,'aggregate':record['aggregate']}),flush=True)
 results['actual_total_candidate_wall_s']=used
 results['files_unchanged']=all(sha(path)==frozen[name]for name,path in paths.items())and all(sha(here/name)==digest for name,digest in frozen.items()if name.endswith('.py')or name=='protocol.md')
 code=save_result(results,here/'results/replay.json')
 print(json.dumps({'actual_total_candidate_wall_s':used,'files_unchanged':results['files_unchanged'],'execution_integrity_ok':results['execution_integrity_ok'],'manifest_sha256':sha(here/'results/replay.json')}))

 return code


if __name__=='__main__':raise SystemExit(main())
