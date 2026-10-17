"""MIT. Exact source-only freeze for both policies and all sealed905 records."""
import hashlib,json,pathlib,re
ROOT=pathlib.Path(__file__).resolve().parents[2];HERE=pathlib.Path(__file__).resolve().parent
H=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/long601')
W=ROOT/'experiments/ordinal-monocular-windowed-map'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 original=H/'plan.json'
 if sha(original)!='f5cf889533e470978a4090b2bcab2906f9dfaa59f85404f2f40de70dddb2f5cd':raise ValueError('original601-plan')
 old=json.loads(original.read_text());inv=H/'results/actual905-v1/external-inventory.json'
 journals={pathlib.Path(e['path']).stem:e for e in json.loads(inv.read_text())['files']if pathlib.Path(e['path']).name in ['nominal.jsonl','prefix.jsonl','empty.jsonl','frozen.jsonl']}
 if len(journals)!=4:raise ValueError('all-original905-cases')
 files=set()
 def visit(p):
  p=p.resolve()
  if p in files:return
  files.add(p)
  for ref in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",p.read_text()):
   if ref.startswith('.'):visit(p.parent/ref)
 visit(HERE/'driver.mjs');visit(H/'adapter.mjs')
 for p in HERE.rglob('*'):
  if p.is_file() and p.name!='plan.json' and 'results' not in p.relative_to(HERE).parts:files.add(p)
 controls=HERE/'public-controls/proof.json';cp=json.loads(controls.read_text())
 if cp['status']!='pass':raise ValueError('actual-nine-controls-required')
 for rel,v in cp['inputs'].items():
  p=ROOT/rel
  if p.stat().st_size!=v['bytes']or sha(p)!=v['sha256']:raise ValueError('actual-nine-source-current:'+rel)
  files.add(p)
 d=json.loads((HERE/'public-derivation.json').read_text())
 manager=(HERE/'public-manager.mjs').read_text()
 if hashlib.sha256(manager.encode()).hexdigest()!=d['manager_derived_sha256']:raise ValueError('public-manager-source')
 for e in reversed(d['manager_import_edits']):manager=manager.replace(e['after'],e['before'])
 if hashlib.sha256(manager.encode()).hexdigest()!=d['manager_original_sha256']or manager!=(HERE/'manager.mjs').read_text():raise ValueError('import-only-manager-inverse')
 actual16=json.loads((W/'controls/proof.json').read_text())
 if actual16['status']!='pass':raise ValueError('actual16-required')
 for e in json.loads((W/'public/derivation.json').read_text())['entries']:
  p=W/'public'/e['path'];text=p.read_bytes().decode()
  if sha(p)!=e['derived_sha256']:raise ValueError('windowed-provided-source')
  for edit in reversed(e['edits']):text=text.replace(edit['after'],edit['before'])
  if hashlib.sha256(text.encode()).hexdigest()!=e['original_sha256']or actual16['inputs'][e['original_git_path']]['sha256']!=e['original_sha256']:raise ValueError('actual16-inverse-source-join')
  files.add(p)
 for e in d['canonical_actual905_closure']:
  p=HERE/e['path']
  if sha(p)!=e['sha256']or p.stat().st_size!=e['bytes']:raise ValueError('canonical905-copy-held')
  files.add(p)
 for e in journals.values():
  p=pathlib.Path(e['path'])
  if sha(p)!=e['sha256']or p.stat().st_size!=e['bytes']:raise ValueError('sealed-original-journal')
  files.add(p)
 node=pathlib.Path(old['tools']['node']['path'])
 if item(node)!=old['tools']['node']:raise ValueError('original-node22')
 files.update([original,inv,H/'runtime/research64-plan.json',H/'results/actual905-v1/completed-proof.json',node,W/'controls/proof.json',W/'public/derivation.json'])
 pins={str(p):item(p)for p in sorted(files)}
 plan={'schema':'walkthu-sealed-canonical601-segmented-pair/v1','JSON_is_execution_authorization':False,
  'original_plan':item(original),'journals':journals,'input_adapter_path':str(H/'adapter.mjs'),'node':str(node),
  'cases':[{'name':'nominal','count':601},{'name':'prefix','count':301},{'name':'empty','count':1},{'name':'frozen','count':2}],
  'profiles':['adjacent','windowed'],'transactions_per_profile':905,'total_transactions':1810,'pins':pins,
  'actual_controls_proof':str(controls),'actual_windowed16_proof':str(W/'controls/proof.json'),
  'limits':{'whole_seconds':180,'work_seconds':150,'cpu':[2],'own_bytes':1024**3,'other_bytes':3*1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'output_bytes':128*1024**2},
  'epoch_policy':'Physical/source epoch, absolute source readOrdinal, receipt epoch/times, image frame, IDs and all raw clock fields unchanged. Only logical owner/requestId/requestSequence/skips explicitly derived, with complete original input sidecar.',
  'reset_policy':'Exactly next read after consumed geometric lost; each source read once. Source/clock/lineage failure fatal. One active map, maximum601 segments; every later gauge unregistered.',
  'exact_comparisons':'Original canonical default outputs through first loss; windowed first-segment phases/poses exact; fresh301 full normalized prefix independently for both policies.',
  'scope':'Same sealed features+headers, no image decode/frontend rerun/GT/offset/threshold change. No concatenated world path or physical calibration/heading/accuracy claim.',
  'complete_OS_stdlib_DSO_attestation':False}
 p=HERE/'plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'source_only':True,'pins':len(pins),'sha256':sha(p),'transactions':1810}))
if __name__=='__main__':main()
