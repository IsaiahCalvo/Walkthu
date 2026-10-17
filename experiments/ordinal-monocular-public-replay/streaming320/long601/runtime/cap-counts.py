"""MIT. Parse actual eight unskipped stdlib controls, not test-source counts."""
import json
from pathlib import Path
import re
import sys
out=Path(sys.argv[1]);text=(out/'researchCap8.stderr').read_text()
assert re.search(r'^Ran 8 tests in ',text,re.M) and re.search(r'^OK$',text,re.M)
assert len(re.findall(r'^test_.* \.\.\. ok$',text,re.M))==8
result={'schema':'long601-research64-cap8-counts/v1','tests':8,'pass':8,'fail':0,'skip':0,'provided_image_byte_read_decode_or_geometry':False}
(out/'actual-cap-controls.json').write_text(json.dumps(result,indent=2,sort_keys=True)+'\n')
print(json.dumps(result))
