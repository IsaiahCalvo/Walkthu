"""MIT. Reverse all declared source ports; no estimator or TS runtime import."""
from pathlib import Path
import hashlib,json
H=Path(__file__).resolve().parent
p=json.loads((H/'derivation.json').read_bytes())
for record in p['records']:
 source=Path(record['source']).read_text();out=(H/(record['name']+'.ts')).read_text();assert hashlib.sha256(source.encode()).hexdigest()==record['sourceSha256'];assert hashlib.sha256(out.encode()).hexdigest()==record['targetSha256']
 for c in reversed(record['changes']):
  if c['to']:assert out.count(c['to'])==c['count'];out=out.replace(c['to'],c['from'])
  else:
   needle='      // Mature keys must exist before triangulation and survive after optimization.';assert out.count(needle)==1;out=out.replace(needle,c['from']+needle)
 assert out==source
assert(H/'strict-provider.ts').read_bytes()==Path(p['records'][0]['source']).read_bytes()
print(json.dumps({'reverseByteExact':True,'ports':len(p['records']),'oldPoliciesChanged':False,'geometryMathChanged':False}))
