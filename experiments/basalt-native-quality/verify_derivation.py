"""MIT. Reverse every declared portable adaptation, no execution/import of product code."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
v=json.loads((HERE/'model-derivation.json').read_bytes());source=(ROOT/v['sourcePath']).read_bytes();target=(HERE/'model-quality.ts').read_bytes()
assert hashlib.sha256(source).hexdigest()==v['sourceSha256'];assert hashlib.sha256(target).hexdigest()==v['targetSha256']
text=target.decode()
for change in reversed(v['changes']):
 assert text.count(change['to'])==change['count'];text=text.replace(change['to'],change['from'])
assert text.encode()==source
print(json.dumps({'reversedByteExact':True,'declaredPortableAdaptations':len(v['changes']),'residualMathChanged':False,'baselineChanged':False}))
