"""MIT. Freeze source/metadata identities, without opening raw rows or GT."""
import argparse
import hashlib
import json
from pathlib import Path
import resource
import time
import uuid
from post_metrics import HERE, ROOT, REFERENCE_SHA, read_json, pin


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (128*1024**2, 128*1024**2))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--binding', required=True)
    parser.add_argument('--binding-sha256', required=True)
    parser.add_argument('--output-plan', required=True)
    args = parser.parse_args()
    binding_path = Path(args.binding)
    if binding_path.is_symlink() or binding_path.stat().st_size > 1024**2:
        raise ValueError('bounded-regular-binding-metadata')
    raw = binding_path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.binding_sha256:
        raise ValueError('independently-pinned-binding-metadata')
    binding = read_json(raw)
    if binding.get('schema') != 'walkthu-GNU-v2-accuracy-input-binding/v1':
        raise ValueError('actual-producer-raw-binding-schema')
    required = [HERE/n for n in ('post_metrics.py', 'runner_inputs.py', 'raw_adapter.py', 'normalized.py', 'evaluator.py')]
    required += [ROOT/'experiments'/n for n in ('public-device-translation-score/assess.py', 'basalt-optimizer-admission/classify.py')]
    # These are source bodies, not recordings or references. Actual raw file
    # identity/seal semantics remain the released scoring worker's responsibility.
    sources = {str(p): pin(p) for p in required}
    reference = Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16/mav0/mocap0/data.csv')
    if reference.is_symlink() or not reference.is_file() or reference.stat().st_size != 1876721:
        raise ValueError('fixed-reference-metadata')
    ref = dict(path=str(reference), realpath=str(reference.resolve(strict=True)),
               bytes=1876721, sha256=REFERENCE_SHA)
    parent = Path('/workspace/scratch/native-basalt-gnu-accuracy-external')
    output = Path(args.output_plan)
    if output.parent != parent/'plans' or output.exists() or any(p.is_symlink() for p in output.parents):
        raise ValueError('fresh-unalias-plan-output')
    output.parent.mkdir(parents=True, exist_ok=True)
    plan = {'schema': 'walkthu-GNU-v2-post-metrics-plan/v1', 'source_pins': sources,
            'raw_inputs': binding, 'reference': ref, 'output': str(parent/('actual-'+uuid.uuid4().hex))}
    body = (json.dumps(plan, sort_keys=True, indent=2)+'\n').encode()
    with output.open('xb') as f:
        f.write(body)
    if hashlib.sha256(binding_path.read_bytes()).hexdigest() != args.binding_sha256 or any(pin(p) != sources[str(p)] for p in required):
        raise ValueError('source-binding-postguard')
    if time.monotonic()-started >= 15:
        raise ValueError('metadata-freeze-observed-bound')
    print(json.dumps({'schema': 'walkthu-GNU-v2-metric-freeze/v1', 'plan': pin(output),
                      'binding_sha256': args.binding_sha256, 'raw_or_reference_rows_read': False,
                      'elapsed_s': time.monotonic()-started}))


if __name__ == '__main__':
    main()
