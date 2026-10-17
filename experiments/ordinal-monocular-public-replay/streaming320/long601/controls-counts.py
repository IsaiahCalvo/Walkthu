"""MIT. Exact authored case counts, no data/geometry."""
import json
from pathlib import Path
import re
import sys
out=Path(sys.argv[1])
a=(out/'comparison4.stdout').read_text()
b=(out/'source3.stderr').read_text()
for name,n in [('tests',4),('pass',4),('fail',0),('cancelled',0),('skipped',0),('todo',0)]:
 values=re.findall(r'^# '+name+r' (\d+)$',a,re.M)
 assert values==[str(n)],(name,values)
assert re.search(r'^Ran 3 tests in ',b,re.M) and re.search(r'^OK$',b,re.M)
result={'schema':'provided-streaming320-long601-source7-counts/v1','tests':7,'pass':7,'fail':0,'skip':0,'provided_image_decode_or_numeric_geometry':False}
(out/'actual-controls.json').write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
print(json.dumps(result))
