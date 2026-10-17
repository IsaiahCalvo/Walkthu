"""MIT. Import-only manager derivation; canonical905 bodies copied byte-exact."""
import hashlib,json,pathlib,re
ROOT=pathlib.Path(__file__).resolve().parents[2];HERE=pathlib.Path(__file__).resolve().parent
H=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/long601')
def sha(raw):return hashlib.sha256(raw).hexdigest()
def main():
 plan=json.loads((H/'plan.json').read_text());original=pathlib.Path(plan['public_backend_path']);base=original.parents[1]
 closure=set()
 def visit(p):
  p=p.resolve()
  if p in closure:return
  closure.add(p)
  for ref in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",p.read_text()):
   if ref.startswith('.'):visit(p.parent/ref)
 visit(original);visit(base/'ordinal-monocular-streaming-bootstrap/frame-owner.mjs')
 for p in list(closure):
  parent=p.parent
  while parent!=base:
   for name in ('LICENSE','NOTICE'):
    if (parent/name).is_file():closure.add(parent/name)
   parent=parent.parent
 pins=json.loads((H/'runtime/research64-plan.json').read_text())['inputs']
 entries=[]
 for p in sorted(closure):
  raw=p.read_bytes();held=pins[str(p)]
  if len(raw)!=held['bytes'] or sha(raw)!=held['sha256']:raise ValueError('actual905-body:'+str(p))
  target=HERE/'canonical-backend'/p.relative_to(base);target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(raw)
  entries.append({'path':str(target.relative_to(HERE)),'original_path':str(p),'bytes':len(raw),'sha256':sha(raw),'body_unchanged':True})
 source=(HERE/'manager.mjs').read_text();edits=[
  ("../ordinal-monocular-streaming-bootstrap/frame-owner.mjs","./canonical-backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs"),
  ("../ordinal-monocular-streaming-tracking/tracker.mjs","./canonical-backend/ordinal-monocular-streaming-tracking/tracker.mjs"),
  ("../ordinal-monocular-windowed-map/backend/ordinal-monocular-streaming-tracking/tracker.mjs","../ordinal-monocular-windowed-map/public/backend/ordinal-monocular-streaming-tracking/tracker.mjs")]
 derived=source
 for before,after in edits:
  if derived.count(before)!=1:raise ValueError('one-import-only')
  derived=derived.replace(before,after)
 (HERE/'public-manager.mjs').write_text(derived)
 (HERE/'public-derivation.json').write_text(json.dumps({'schema':'walkthu-segmented-public-import-only/v1','canonical_actual905_closure':entries,
  'manager_original_sha256':sha(source.encode()),'manager_derived_sha256':sha(derived.encode()),'manager_import_edits':[{'before':a,'after':b}for a,b in edits],
  'numeric_geometry_or_default_changed':False},indent=2)+'\n')
 print(json.dumps({'source_only':True,'canonical_entries':len(entries)}))
if __name__=='__main__':main()
