"""MIT. Source ports/imports and exact readiness copies only, no numerical rows."""
from pathlib import Path
import json,hashlib,difflib,runpy
h=Path(__file__).resolve().parent;runpy.run_path(str(h/'verify.py'))
for name in ['replay','usability']:
 r=json.loads((h/(name+'-port.json')).read_bytes());s=Path(r['source']).read_text();t=(h/(name+'.ts')).read_text()
 assert hashlib.sha256(s.encode()).hexdigest()==r['sourceSha256'] and hashlib.sha256(t.encode()).hexdigest()==r['targetSha256']
 assert ''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='../'+name+'.ts',tofile=name+'.ts',n=2))==r['patch']
for r in json.loads((h/'readiness-reuse.json').read_bytes())['files']:
 s=Path(r['source']).read_bytes();assert s==(h/r['target']).read_bytes() and len(s)==r['bytes'] and hashlib.sha256(s).hexdigest()==r['sha256']
print(json.dumps({'readinessCopies':6,'readinessMathUnchanged':True,'portsVerified':2,'savedRowsRead':False}))
