"""MIT. Freeze exact historical905 reads and new source; no image decode or solver."""
import hashlib,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[3];HERE=pathlib.Path(__file__).resolve().parent
H=pathlib.Path('/tmp/indoor-partial-policy/experiments/ordinal-monocular-partial-replay')
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as s:
  for b in iter(lambda:s.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 frontend=H/'plan.json';old=json.loads(frontend.read_text());runtime={'pins':{e['path']:e for e in old['pins']}}
 pins=dict(runtime['pins'])
 for p,v in pins.items():
  current=item(pathlib.Path(p))
  if any(current[k]!=v[k] for k in ['bytes','sha256','realpath']):raise ValueError('original-held-runtime-pin:'+p)
 inv=json.loads((H/'results/actual305-v2/external-inventory.json').read_text())
 journals={pathlib.Path(e['path']).stem:e for e in inv['files'] if pathlib.Path(e['path']).name in ['nominal.jsonl','prefix.jsonl','empty.jsonl','frozen.jsonl']}
 if set(journals)!=set(['nominal','prefix','empty','frozen']):raise ValueError('all905-journals')
 for p in HERE.rglob('*'):
  if p.is_file() and p!=HERE/'plan.json':pins[str(p)]=item(p)
 for e in journals.values():pins[e['path']]=item(pathlib.Path(e['path']))
 for p in [frontend,H/'producer.py',H/'geometry-binding.mjs',pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs'),H/'results/actual305-v2/completed-proof.json',ROOT/'experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json',pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')]:pins[str(p)]=item(p)
 plan={'schema':'walkthu-sealed-partial305-pool-support-audit/v1','JSON_is_execution_authorization':False,
  'frontend_plan':item(frontend),'journals':journals,'frames':old['frames'],'calibration':old['calibration'],'virtual_K':old['virtual_K'],'cases':[{'name':'nominal','count':201},{'name':'prefix','count':101},{'name':'empty','count':1},{'name':'frozen','count':2}],
  'input_adapter_path':str(H/'geometry-binding.mjs'),'normalizer_path':str(pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs')),'producer_path':str(H/'producer.py'),
  'node':old['node'],'python':old['python'],
  'actual5_proof':str(HERE/'controls/proof.json'),'priorRecovery':{},'actual21_proof':str(ROOT/'experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json'),'actual6_proof':str(HERE.parent/'public-replay/controls/proof.json'),
  'pins':pins,'limits':{'whole_seconds':120,'work_seconds':95,'cleanup_and_postguard_publication_seconds':25,'cpu':[2],'own_bytes':1024**3,'other_bytes':1536*1024**2,'shared_unallocated_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'output_bytes':64*1024**2,'journal_bytes':48*1024**2,'row_bytes':65536,'tmp_floor_bytes':512*1024**2,'workspace_floor_bytes':128*1024**2},
  'scope':'Read-only candidate support from two genuine private old-map checkpoints on sealed partial60 FIRST201+fresh101+empty1/frozen2. Exact original three poses/input/header/pixel parity. No pooled pose implementation or numerical changes.',
  'negative_scope':'Existing empty/frozen controls remain; prior matched-input adversarial tests are independently sealed in diagnostic2107 and do not qualify pooled geometry',
  'complete_OS_stdlib_DSO_attestation':False}
 p=HERE/'plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(pins),'sha256':sha(p),'numerical_or_image_execution':False}))
if __name__=='__main__':main()
