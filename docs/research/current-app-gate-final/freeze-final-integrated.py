"""Freeze exact materialized inputs for a NEW, explicitly released final gate.

This is a separate bounded preparation phase, not permission to launch a build.
Run only after the browser/source materialization owners have released them.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid

START = time.monotonic()
q = argparse.ArgumentParser()
q.add_argument('--root', required=True, type=Path)
q.add_argument('--canonical-root', required=True, type=Path)
q.add_argument('--materialization', required=True, type=Path)
q.add_argument('--next-output', required=True, type=Path)
q.add_argument('--output', required=True, type=Path)
q.add_argument('--stage', required=True, choices=('build', 'full'))
q.add_argument('--workers', required=True, type=int, choices=(1, 3))
q.add_argument('--other-future-bytes', required=True, type=int)
q.add_argument('--source-head', required=True)
q.add_argument('--next-total-cap-bytes', type=int, default=256 * 1024 ** 2)
q.add_argument('--release', action='store_true')
a = q.parse_args()
M = 1024 ** 2
G = 1024 ** 3
root = a.root.resolve()
canonical = a.canonical_root.resolve()
folder = Path(__file__).resolve().parent
assert root.is_relative_to('/tmp') and a.output.is_relative_to('/dev/shm')
assert root != canonical and a.other_future_bytes >= 128 * M
assert not a.output.exists() and 128 * M <= a.next_total_cap_bytes <= 512 * M
assert a.next_output.is_relative_to('/dev/shm')
assert (root / 'apps/web/.next').is_symlink()
assert (root / 'apps/web/.next').resolve(strict=True) == a.next_output.resolve(strict=True)


def git(directory, *argv):
    return subprocess.check_output(['git', *argv], cwd=directory, text=True, timeout=15).strip()


def sha(path):
    assert time.monotonic() - START < 170, 'freeze work170s'
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def metadata(path):
    s = Path(path).stat()
    return {k: getattr(s, k) for k in
            ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')}


def pin(path):
    return {'path': str(Path(path).resolve()), 'sha256': sha(path)}


def allocated(directory):
    return sum(p.stat().st_blocks * 512 for p in directory.rglob('*')
               if p.is_file() and not p.is_symlink())


prior_outputs = []
for directory in (root, canonical):
    assert git(directory, 'rev-parse', 'HEAD') == a.source_head
    dirty = git(directory, 'status', '--porcelain', '--untracked-files=all')
    # A completed separate build qualifier may have left only its three NEW
    # supervisor evidence files. All other untracked files still fail closed.
    for row in dirty.splitlines():
        assert (row.startswith('?? docs/research/indoor-final-integration/final-build-')
                and row.endswith(('.json', '.claim', '.log'))), row
        assert directory == root, 'canonical checkout must remain clean'
        prior_outputs.append(pin(root / row[3:]))
copy = json.loads((a.materialization / 'receipt.json').read_bytes())
assert copy['status'] == 'passed' and copy['sourceHead'] == a.source_head
assert sha(a.materialization / 'dependencies.json') == copy['dependencyManifestSha256']
assert sha(a.materialization / 'source-materialization.json') == copy['sourceManifestSha256']
materialized = json.loads((a.materialization / 'source-materialization.json').read_bytes())
tracked = git(root, 'ls-files').splitlines()
assert [r['relative'] for r in materialized] == tracked, 'entire tracked input closure required'
sources = []
for row in materialized:
    relative = row['relative']
    paths = [root / relative, canonical / relative, Path(row['selected'])]
    expected = row['sha256']
    assert all(not path.is_symlink() and sha(path) == expected for path in paths)
    sources.append({'relative': relative, 'selected': str(paths[2]), 'sha256': expected,
                    'targetStat': metadata(paths[0]), 'canonicalStat': metadata(paths[1]),
                    'selectedStat': metadata(paths[2])})
deps = json.loads((a.materialization / 'dependencies.json').read_bytes())
for row in deps['files']:
    assert sha(row['source']) == sha(row['target']) == row['sha256']
    row['sourceStat'] = metadata(row['source'])
    row['targetStat'] = metadata(row['target'])
    assert row['sourceStat']['st_dev'] == row['targetStat']['st_dev']
    assert row['sourceStat']['st_ino'] == row['targetStat']['st_ino']
for alias, target in deps['aliases'].items():
    path = Path(alias)
    assert path.is_symlink() and path.resolve(strict=True) == Path(target).resolve(strict=True)
    assert path.resolve(strict=True).is_relative_to(root)
a.output.mkdir(mode=0o700)
source_file = a.output / 'source-files.json'
dep_file = a.output / 'dependencies.json'
source_file.write_text(json.dumps(sources, indent=2) + '\n')
dep_file.write_text(json.dumps(deps, indent=2) + '\n')
node = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
assert subprocess.check_output([str(node), '--version'], text=True, timeout=5).strip() == 'v22.23.3'
initial = allocated(a.next_output)
assert initial < a.next_total_cap_bytes
identity = str(uuid.uuid4())
label = 'final-' + ('build-' if a.stage == 'build' else 'full-') + identity
plan = {'schema': 'walkthu-final-integrated-gate/v2', 'release': a.release,
        'root': str(root), 'canonical_root': str(canonical), 'source_head': a.source_head,
        'stage': a.stage, 'command': ['npm', 'run', 'build' if a.stage == 'build' else 'verify:lint'],
        'workers': a.workers, 'node_options': '--max-old-space-size=2048',
        'own_future_bytes': (4 if a.workers == 3 else 3) * G,
        'other_future_bytes': a.other_future_bytes, 'inside_margin_bytes': G,
        'cpu_affinity': [1, 3], 'next_output': str(a.next_output),
        'initial_next_allocated_bytes': initial, 'next_total_cap_bytes': a.next_total_cap_bytes,
        'next_growth_reserve_bytes': a.next_total_cap_bytes - initial,
        'tmp_growth_reserve_bytes': 128 * M, 'evidence_total_cap_bytes': 128 * M,
        'bounds': {'pre_s': 90, 'inner_s': 3680 if a.stage == 'full' else 720,
                   'cleanup_s': 20, 'post_s': 90, 'publication_s': 20,
                   'whole_s': 3900 if a.stage == 'full' else 940},
        'output': '/dev/shm/walkthu-final-' + a.stage + '-actual-' + identity,
        'label': label, 'node': str(node), 'python': str(Path(sys.executable).resolve()),
        'source_manifest': pin(source_file), 'dependencies': pin(dep_file),
        'pins': [pin(path) for path in
                 (node, (node.parent / 'npm').resolve(), Path(sys.executable).resolve(),
                  folder / 'run-final-integrated.py', Path(__file__).resolve(),
                  root / 'scripts/check-application-gate.py',
                  a.materialization / 'receipt.json',
                  a.materialization / 'source-materialization.json',
                  a.materialization / 'dependencies.json')],
        'materialization_receipt': pin(a.materialization / 'receipt.json'),
        'prior_outputs': prior_outputs,
        'evidence_limits': ['Release flag is necessary but fresh root admission is also required.',
                            'No source/config, installed package, default output setting or npm command changes.',
                            'Build stage qualifies actual new symlink layout only; full default gate remains separate.',
                            'Full gate may reuse NEW qualified build output; historical outputs are untouched.']}
path = a.output / 'plan.json'
path.write_text(json.dumps(plan, indent=2) + '\n')
assert time.monotonic() - START < 175
print(json.dumps({'plan': str(path), 'sha256': sha(path), 'release': a.release,
                  'stage': a.stage, 'sourceHead': a.source_head,
                  'sourceFiles': len(sources), 'installedFiles': len(deps['files']),
                  'elapsed_s': time.monotonic() - START}), flush=True)
