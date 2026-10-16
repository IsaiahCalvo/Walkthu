"""Pre-data loader safety correction, remaining original serial build budget only."""
import argparse,hashlib,json,os,signal,subprocess,time
from pathlib import Path


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args();root=Path(args.external).resolve();here=Path(__file__).resolve().parent;results=here/'results'
 initial=results/'ready-build-loader.json';old=json.loads(initial.read_text());remaining=900-old['total_build_wall_s']
 if old['build_exit']!=0 or not old['inputs_unchanged']or remaining<=0:raise ValueError('Valid remaining build budget required')
 hashes={p:sha(Path(p))for p in old['frozen_inputs_sha256']};command=old['build_command'];start=time.monotonic()
 with(results/'clock-safety-build.log').open('w')as log:
  child=subprocess.Popen(command,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
  try:code=child.wait(timeout=remaining)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGTERM)
   try:child.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
   code=124
 result={'previous_build_sha256':sha(initial),'previous_total_build_wall_s':old['total_build_wall_s'],'incremental_wall_s':time.monotonic()-start,'build_command':command,'build_exit':code,'frozen_inputs_sha256':hashes,'inputs_unchanged':all(sha(Path(p))==h for p,h in hashes.items()),'correction':'Pre-data output-failure latch, raw maximum consumed-IMU gap metadata/20ms source guard, image-feature bounds validation. Original estimator/frontend math/config unchanged; public sensor still not acquired.'}
 result['total_build_wall_s']=old['total_build_wall_s']+result['incremental_wall_s'];(results/'ready-build.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result));return 0 if code==0 and result['inputs_unchanged']else 1


if __name__=='__main__':raise SystemExit(main())
