"""MIT. Freeze exact historical905 reads and new source; no image decode or solver."""
import hashlib,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[3];HERE=pathlib.Path(__file__).resolve().parent
H=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/long601')
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as s:
  for b in iter(lambda:s.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 frontend=H/'plan.json';old=json.loads(frontend.read_text());runtime=json.loads((HERE.parent/'public-replay/plan.json').read_text())
 pins=dict(runtime['pins'])
 for p,v in pins.items():
  current=item(pathlib.Path(p))
  if any(current[k]!=v[k] for k in ['bytes','sha256','realpath']):raise ValueError('original-held-runtime-pin:'+p)
 inv=json.loads((H/'results/actual905-v1/external-inventory.json').read_text())
 journals={pathlib.Path(e['path']).stem:e for e in inv['files'] if pathlib.Path(e['path']).name in ['nominal.jsonl','prefix.jsonl','empty.jsonl','frozen.jsonl']}
 if set(journals)!=set(['nominal','prefix','empty','frozen']):raise ValueError('all905-journals')
 for p in HERE.rglob('*'):
  if p.is_file() and p!=HERE/'plan.json':pins[str(p)]=item(p)
 for e in journals.values():pins[e['path']]=item(pathlib.Path(e['path']))
 for p in [frontend,H/'producer.py',H/'adapter.mjs',H.parent/'normalize.mjs',H/'results/actual905-v1/completed-proof.json',ROOT/'experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json',pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')]:pins[str(p)]=item(p)
 plan={'schema':'walkthu-sealed2107-old-map-recovery-diagnostics/v1','JSON_is_execution_authorization':False,
  'frontend_plan':item(frontend),'journals':journals,'frames':old['frames'],'calibration':old['calibration'],'virtual_K':old['virtual_K'],'cases':[{'name':'nominal','count':601},{'name':'prefix','count':301},{'name':'empty','count':1},{'name':'frozen','count':2},{'name':'wrong-image','count':601},{'name':'shuffle','count':601}],
  'input_adapter_path':str(H/'adapter.mjs'),'normalizer_path':str(H.parent/'normalize.mjs'),'producer_path':str(H/'producer.py'),
  'node':'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node','python':old['python'],
  'actual5_proof':str(HERE/'controls/proof.json'),'priorRecovery':{},'actual21_proof':str(ROOT/'experiments/ordinal-monocular-map-recovery/evidence/attempt1/proof.json'),'actual6_proof':str(HERE.parent/'public-replay/controls/proof.json'),
  'pins':pins,'limits':{'whole_seconds':240,'work_seconds':210,'cleanup_and_postguard_publication_seconds':25,'cpu':[2],'own_bytes':1024**3,'other_bytes':1536*1024**2,'shared_unallocated_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'output_bytes':64*1024**2,'journal_bytes':48*1024**2,'row_bytes':65536,'tmp_floor_bytes':512*1024**2,'workspace_floor_bytes':128*1024**2},
  'scope':'Diagnostic baseline parity and explicit wrong-image/shuffled negatives; FIRST601 and freshFIRST301 plus empty1/frozen2 exact old sealedinput; no frontend rerun, new feature IDs, GT, offset selection or threshold adjustment',
  'negative_scope':'Seed unchanged; wrong-image uses source0 pixels after lost199; shuffle cyclically permutes current descriptor bytes across unchanged current IDs only. These conditional controls do not estimate a physical revisit false-positive rate',
  'complete_OS_stdlib_DSO_attestation':False}
 inv=json.loads((HERE.parent/'public-replay/results/actual905-v1/external-inventory.json').read_text())
 for entry in inv['files']:
  file=pathlib.Path(entry['path'])
  if file.name.endswith('.recovery.jsonl'):
   plan['priorRecovery'][file.name.removesuffix('.recovery.jsonl')]=entry
   plan['pins'][str(file)]=item(file)
 p=HERE/'plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(pins),'sha256':sha(p),'numerical_or_image_execution':False}))
if __name__=='__main__':main()
