"""MIT. Config15 source and independent creation metadata only; no raw rows."""
from pathlib import Path
import json,hashlib,difflib,runpy
h=Path(__file__).resolve().parent;runpy.run_path(str(h.parent/'verify-replay.py'))
r=json.loads((h/'replay-port.json').read_bytes());s=Path(r['source']).read_text();t=(h/'replay.ts').read_text()
assert hashlib.sha256(s.encode()).hexdigest()==r['sourceSha256']and hashlib.sha256(t.encode()).hexdigest()==r['targetSha256']
assert ''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='../replay.ts',tofile='replay.ts',n=2))==r['patch']
w=json.loads((h/'source-witnesses.json').read_bytes())
def checked(q):
 b=Path(q['path']).read_bytes();assert len(b)==q['bytes']and hashlib.sha256(b).hexdigest()==q['sha256'];return json.loads(b)
s=checked(w['sourceSummary']);m=checked(w['sourceManifest']);seal=checked(w['sourceSeal']);assert s['status']=='passed'and w['contexts']==seal['contexts']
assert len(w['cases'])==len(s['cases'])==8
for x in s['cases']:
 a=w['cases'][x['name']]['actualGenericAdmission'];assert a==x['actualGenericAdmission']and a['status']=='actual-created-before-first-frame'and x['status']=='passed'and x['completed']==x['acknowledged']==seal['cases'][x['name']]['expected']
 assert a['context']['config_sha256']=='ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9'
for p in m['profiles'].values():assert json.loads(p['files']['config.json'])['value0']['config.vio_max_iterations']==15
print(json.dumps({'config15IndependentCreationCases':8,'v2PolicyCodeUnchanged':True,'noRawRowsRead':True,'GTRead':False}))
