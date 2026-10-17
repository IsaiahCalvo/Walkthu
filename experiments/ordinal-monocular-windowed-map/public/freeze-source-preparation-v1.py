"""MIT. Freeze same sealed60 inputs and exact code; no module/geometry/image execution."""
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
 source=H/'plan.json';old=json.loads(source.read_text());pins={e['path']:e for e in old['pins']}
 for raw,v in pins.items():
  current=item(pathlib.Path(raw))
  if any(current[k]!=v[k]for k in ['realpath','bytes','sha256']):raise ValueError('held-partial60-source-pin:'+raw)
 inv=json.loads((H/'results/actual305-v2/external-inventory.json').read_text());journals={pathlib.Path(e['path']).stem:e for e in inv['files']if pathlib.Path(e['path']).name in ['nominal.jsonl','prefix.jsonl','empty.jsonl','frozen.jsonl']}
 if len(journals)!=4:raise ValueError('all-sealed-305-cases')
 for p in HERE.rglob('*'):
  if p.is_file() and p!=HERE/'plan.json':pins[str(p)]=item(p)
 for e in journals.values():
  p=pathlib.Path(e['path']);v=item(p)
  if any(v[k]!=e[k]for k in ['realpath','bytes','sha256']):raise ValueError('sealed-journal-input')
  pins[str(p)]=v
 actual16=ROOT/'experiments/ordinal-monocular-windowed-map/controls/proof.json';proof=json.loads(actual16.read_text())
 if proof['status']!='pass':raise ValueError('actual16-required')
 # Each public source reverses to its genuinely executed16-control source.
 derive=json.loads((HERE/'derivation.json').read_text())
 for e in derive['entries']:
  p=HERE/e['path'];text=p.read_text()
  if sha(p)!=e['derived_sha256']:raise ValueError('derived-source')
  for edit in reversed(e['edits']):text=text.replace(edit['after'],edit['before'])
  if hashlib.sha256(text.encode()).hexdigest()!=e['original_sha256']:raise ValueError('public-inverse')
  if proof['inputs'][e['original_git_path']]['sha256']!=e['original_sha256']:raise ValueError('actual16-source-join')
 extra=[source,H/'geometry-binding.mjs',H/'results/actual305-v2/completed-proof.json',actual16,ROOT/'experiments/ordinal-monocular-windowed-map/controls/plan.json',pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs')]
 for p in extra:pins[str(p)]=item(p)
 plan={'schema':'walkthu-windowed-map-sealed-partial305/v1','JSON_is_execution_authorization':False,'frontend_plan':item(source),
  'frames':old['frames'],'calibration':old['calibration'],'virtual_K':old['virtual_K'],'journals':journals,
  'cases':[{'name':'nominal','count':201},{'name':'prefix','count':101},{'name':'empty','count':1},{'name':'frozen','count':2}],
  'node':old['node'],'actual16_proof':str(actual16),'input_adapter_path':str(H/'geometry-binding.mjs'),
  'normalizer_path':'/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs',
  'pins':pins,'limits':{'whole_seconds':180,'work_seconds':150,'cpu':[2],'own_bytes':1024**3,'other_bytes':3*1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'output_bytes':64*1024**2},
  'scope':'Geometry-only same sealed partial60 features. Exact original phases/three poses and fresh101. No frontend/image/GT/offset/threshold execution or change.',
  'structural_limit':'A wider birth174 cannot be checked175 because old-map PnP already fails; no clip availability improvement is assumed.',
  'complete_OS_stdlib_DSO_attestation':False}
 p=HERE/'plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(pins),'sha256':sha(p),'source_only':True}))
if __name__=='__main__':main()
