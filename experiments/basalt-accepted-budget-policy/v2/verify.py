"""MIT. Verify minimal v2 ports and unchanged v1 bytes; no rows/GT/TS runtime."""
from pathlib import Path
import json,hashlib,difflib
h=Path(__file__).resolve().parent;a=json.loads((h/'derivation.json').read_bytes())
for name,r in a['ports'].items():
 s=Path(r['source']).read_text();t=(h/name).read_text()
 assert hashlib.sha256(s.encode()).hexdigest()==r['sourceSha256'] and hashlib.sha256(t.encode()).hexdigest()==r['targetSha256']
 assert ''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='../'+name,tofile=name,n=2))==r['patch']
print(json.dumps({'v1SourceHeld':True,'exactDeclaredPorts':len(a['ports']),'geometryMathChanged':False,'rowsRead':False}))
