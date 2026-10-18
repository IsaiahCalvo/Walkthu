"""Read-only count audit at the first new-pose boundary; no geometry or raw export."""
import hashlib
import json
from pathlib import Path
import sys

journal = Path('/workspace/scratch/native-basalt-v2-android-api-external/601400c1-e19f-4548-8c92-ff139c034f63/nominal.jsonl')
expected = 'd05a707210c9e692593b4539492cbfcb2746fc887befa5c9a7032b26a8834ec6'


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


assert sha(journal) == expected
previous = set()
rows = []
with journal.open() as stream:
    for index, line in enumerate(stream):
        row = json.loads(line)
        features = row['input']['features']
        ids = {feature['id'] for feature in features}
        if 213 <= index <= 217:
            port = row['localPort']
            rows.append({'readIndex': index, 'inputFeatures': len(ids),
                         'commonWithPreviousInput': len(previous & ids), 'localPortState': port['state'],
                         'rawInputFeaturesEqualPortFeatures': features == port['features']})
        previous = ids
        if index == 217:
            break
assert len(rows) == 5
assert sha(journal) == expected
assert rows[2]['inputFeatures'] == 51 and rows[2]['commonWithPreviousInput'] == 51
assert rows[3]['inputFeatures'] == 0 and rows[3]['localPortState'] == 'unknown'
assert rows[4]['inputFeatures'] == 0 and rows[4]['localPortState'] == 'seeded'
output = Path(sys.argv[1])
if output.exists() or not output.is_absolute():
    raise ValueError('fresh-absolute-safe-output-required')
output.write_text(json.dumps({'schema': 'walkthu-fixed-public-input-boundary-count-audit/v1',
    'journalSha256PrePost': expected, 'rows': rows,
    'decisiveBoundary': 'new numerical pose is followed by genuinely empty unknown input, then empty seeded input',
    'frontendUnknownReason': 'unobserved in sealed localPort journal',
    'geometryExecuted': False, 'truthRead': False, 'imagesRead': False,
    'rawIdsPixelsPosesExported': False}, indent=2) + '\n')
print(json.dumps({'safeRows': len(rows), 'inputIdentityExact': True, 'geometryExecuted': False}))
