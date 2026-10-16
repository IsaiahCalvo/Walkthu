"""MIT. Seal actual built modules into a fixed1202-row replay plan; no row parsing."""
from pathlib import Path
import argparse,hashlib,json
HERE=Path(__file__).resolve().parent
SEALED=Path('/tmp/walkthu-basalt-original-native-raster-480-external/run-2b837f74-72bd-4c91-b989-f3a844b4e9b7')
def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def pin(path):
 p=Path(path).resolve();return{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 cli=argparse.ArgumentParser();cli.add_argument('--build-plan',required=True,type=Path);cli.add_argument('--build-receipt',required=True,type=Path);cli.add_argument('--receipt-sha256',required=True);cli.add_argument('--output',required=True,type=Path);a=cli.parse_args()
 if sha(a.build_receipt)!=a.receipt_sha256:raise ValueError('caller-build-receipt')
 actual=json.loads(a.build_receipt.read_text());build=json.loads(a.build_plan.read_text())
 if sha(a.build_plan)!=actual['plan_sha256']or not actual['passed']or not actual['source_unchanged']or actual['remaining_owned']or not actual['baseline_byte_exact']:raise ValueError('successful-actual-build-required')
 cases={}
 for label,folder in [('tracking240','tracking240-nominal'),('exploratory480','exploratory480-nominal')]:
  module=actual['artifacts'][label]
  if sha(module['path'])!=module['sha256']:raise ValueError('actual-module')
  cases[label]={**build['profiles'][label],'module':module,'tape':pin(SEALED/folder/'abi-tape.jsonl'),'raw':pin(SEALED/folder/'raw.jsonl')}
 sources=[pin(p)for p in sorted(HERE.iterdir())if p.is_file()]
 sources.extend([pin(HERE.parent/'trace.mjs'),pin(HERE.parent/'run_trace.py'),pin(HERE.parent.parent/'basalt-frontend-pipeline/abi-tape.mjs'),pin(a.build_plan),pin(a.build_receipt)])
 plan={'schema':'basalt-trial-continuity-replay-plan-v1','status':'sealed-before-new-runtime','whole_cap_s':600,'execution_cap_s':540,'expected_emissions':1202,'sourceModuleSha256':'659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701','producerSourceSha256':sha(HERE/'source-freeze.json'),'compiledReviewSha256':sha(Path(build['prepared'])/'source-proof.json'),'baselineModule':build['baseline_module'],'cases':cases,'node':build['node'],'host':build['host'],'sources':sources,'groundTruthRead':False,'numericalGateChanges':False,'per_case_s':225,'actual_controls_s':45,'raw_case_bytes_cap':192*1024**2,'external_total_bytes_cap':512*1024**2}
 a.output.write_text(json.dumps(plan,indent=2)+'\n');print(sha(a.output))
if __name__=='__main__':main()
