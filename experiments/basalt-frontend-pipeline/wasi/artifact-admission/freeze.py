"""MIT. Admit exact current artifact plus equivalent actual-path source aliases."""
from pathlib import Path
import hashlib,json,shlex
H=Path(__file__).resolve().parent.parent;C=H/'artifact-admission'
PRIOR=Path('/tmp/walkthu-basalt-frontend-pipeline-external/wasi-frontend-link-9c8d5796-89fc-477a-ad3f-5867df381317')
def pin(p):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 p=json.loads((H/'continuation/plan.json').read_text());known={**p['known_sha256'],**{v['path']:v['sha256']for v in p['sources']}};aliases=[];sdk=Path(p['SDK_namespace']).resolve()
 for dep in p['preserved_depfiles']:
  for item in shlex.split(Path(dep).read_text().replace('\\\n',' ').split(':',1)[1]):
   f=Path(item).resolve();v=pin(f)
   if known.get(str(f))==v['sha256']or f.is_relative_to(sdk):continue
   suffix=str(f).split('/experiments/',1)[1];matches=[k for k,d in known.items()if d==v['sha256']and k.endswith('/experiments/'+suffix)]
   if not matches:raise ValueError('no-original-identical-source-authority:'+str(f))
   if str(f)not in [x['path']for x in aliases]:aliases.append({**v,'corresponding_predeclared_identical_path':matches[0]})
 if len(aliases)!=6:raise ValueError('expected-six-explicit-local-shim-aliases')
 p.update(schema='walkthu-original-flow-current-artifact-parity-v1',commands=[],status='frozen-before-any-numeric-comparison',source_aliases=aliases,postbuild_frontend=pin(PRIOR/'frontend.wasm'),postbuild_prior_receipt=pin(PRIOR/'receipt.json'),whole_cap_s=240,execution_cap_s=220,historically_fully_exact_path_preattested=False)
 p['known_sha256'].update({v['path']:v['sha256']for v in aliases+[p['postbuild_frontend'],p['postbuild_prior_receipt']]})
 p['sources'] += [pin(H/'continuation/plan.json')]+[pin(f)for f in sorted(C.iterdir())if f.is_file()and f.name!='plan.json']
 (C/'plan.json').write_text(json.dumps(p,indent=2)+'\n');print(hashlib.sha256((C/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
