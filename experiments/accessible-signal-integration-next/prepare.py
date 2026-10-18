# SPDX-License-Identifier: MIT
"""Source-only, streaming identities for the focused authored integration check."""
import hashlib
import json
import os
from pathlib import Path
import resource

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MODULES = Path('/workspace/scratch/indoor-runtime/node_modules')
NODE = Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')


def pin(path):
    source = Path(path)
    body = hashlib.sha256()
    with source.open('rb') as stream:
        for block in iter(lambda: stream.read(32768), b''):
            body.update(block)
    return {'path': str(source), 'realpath': str(source.resolve()),
            'bytes': source.stat().st_size, 'sha256': body.hexdigest()}


def main():
    os.sched_setaffinity(0, {0})
    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024**2,) * 2)
    paths = [NODE, HERE / 'prepare.py', HERE / 'run.py', HERE / 'focused.config.mjs', HERE / 'baseline-phone-lab.ts']
    paths += [ROOT / 'packages/shared/src/indoor' / name for name in (
        'phone-lab-activity-time-bin.ts', 'phone-lab-activity-time-bin.test.ts', 'phone-lab.ts',
        'activity-time-bin.ts', 'activity.ts', 'phone-lab-camera.ts', 'types.ts', 'engine.ts', 'registration.ts')]
    for name in ('package.json', 'tsconfig.json', 'tsconfig.base.json'):
        if (ROOT / name).is_file():
            paths.append(ROOT / name)
    pending, seen, missing_optional = ['vitest', 'vite', 'esbuild'], set(), []
    # Installed runtime dependencies only. Peers not selected by node environment
    # and OS/stdlib/DSO closure are explicitly outside this source attestation.
    while pending:
        name = pending.pop()
        package = MODULES / name
        if name in seen:
            continue
        seen.add(name)
        manifest = package / 'package.json'
        if not manifest.is_file():
            raise ValueError('missing selected runtime package: ' + name)
        info = json.loads(manifest.read_text())
        for dependency in info.get('dependencies', {}):
            if (MODULES / dependency / 'package.json').is_file():
                pending.append(dependency)
            else:
                raise ValueError('missing installed runtime dependency: ' + dependency)
        for dependency in info.get('optionalDependencies', {}):
            if (MODULES / dependency / 'package.json').is_file():
                pending.append(dependency)
            else:
                missing_optional.append(dependency)
        for path in package.rglob('*'):
            if path.is_file():
                paths.append(path)
    pins = [pin(path) for path in sorted(set(paths))]
    if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 > 48 * 1024**2:
        raise RuntimeError('source-only preparation RSS exceeded 48 MiB')
    record = {'protocol': 'accessible-signal-exact-activity-source-freeze-v1',
              'audited_canonical_head': '82a8ddf78ce39f9e24dacb43cd9d4426d7d53abc',
              'scope': 'new authored adapter-to-unchanged-candidate integration; no private source',
              'pins': pins, 'selected_runtime_packages': sorted(seen),
              'missing_optional_packages': sorted(set(missing_optional)),
              'dependency_limit': 'installed selected runtime dependency bodies; unselected peers and OS/stdlib/DSO closure not attested',
              'node_modules_alias': {'path': str(ROOT / 'node_modules'), 'target': str(MODULES)},
              'source_only_peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024}
    out = HERE / 'source-freeze-v1.json'
    with out.open('x') as stream:
        json.dump(record, stream, indent=2)
        stream.write('\n')
    print(json.dumps({'freeze_sha256': pin(out)['sha256'], 'pins': len(pins),
                      'selected_packages': len(seen), 'bytes': sum(p['bytes'] for p in pins),
                      'source_only_peak_rss_bytes': record['source_only_peak_rss_bytes']}))


if __name__ == '__main__':
    main()
