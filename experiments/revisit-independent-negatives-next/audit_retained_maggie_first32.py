# SPDX-License-Identifier: MIT
"""Offline first32-position diagnostic; no network, pose or matcher input path."""
import hashlib
import json
import os
from pathlib import Path
import sys
import zlib
from author_calibration_compatibility import audit


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(32768), b''):
            h.update(block)
    return h.hexdigest()


def main():
    planfile, expected, outfile = sys.argv[1:]
    plan = json.loads(Path(planfile).read_text())

    def guard():
        if sha(planfile) != expected:
            raise ValueError('frozen retained-prefix plan mismatch')
        for pin in plan['pins']:
            if Path(pin['path']).stat().st_size != pin['bytes'] or sha(pin['path']) != pin['sha256']:
                raise ValueError('fixed source/tool/input mismatch')

    guard()
    compressed = Path(plan['compressed_prefix']).read_bytes()
    calibration = Path(plan['calibration']).read_bytes()
    if len(compressed) != 16384 or len(calibration) != 109:
        raise ValueError('only fixed retained source sizes admitted')
    decoder = zlib.decompressobj(-15)
    prefix = decoder.decompress(compressed, 65536)
    if len(prefix) != 65536 or decoder.eof:
        raise ValueError('retained partial source expansion differs from sealed acquisition')
    result = audit(prefix, calibration)
    result.update({'execution_status': 'completed-diagnostic', 'selection': 'body positions0..31; invalid/unavailable retained',
                   'compressed_source_scope': 'partial test2_maggie prefix, not whole-member integrity',
                   'compressed_prefix_sha256': hashlib.sha256(compressed).hexdigest(),
                   'calibration_observed_sha256': hashlib.sha256(calibration).hexdigest(),
                   'source_pre_held': True, 'no_network': True,
                   'interpretation': 'Necessary axis serialization compatibility only; no calibration promotion or physical accuracy/FPR claim'})
    guard()
    result['source_post_held'] = True
    path = Path(outfile)
    with path.open('x') as f:
        json.dump(result, f, indent=2)
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    print(json.dumps({'execution_status': result['execution_status'], 'safe_result_sha256': sha(path)}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
