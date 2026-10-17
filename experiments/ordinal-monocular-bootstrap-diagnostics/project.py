"""MIT. Bounded sealed-row count projection; never executes geometry or reads images/GT."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import time


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(65536), b''):
            h.update(block)
    return h.hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('plan')
    parser.add_argument('expected')
    parser.add_argument('out')
    args = parser.parse_args()
    resource.setrlimit(resource.RLIMIT_AS, (256 << 20, 256 << 20))
    resource.setrlimit(resource.RLIMIT_FSIZE, (4 << 20, 4 << 20))
    started = time.monotonic()
    plan_bytes = Path(args.plan).read_bytes()
    if hashlib.sha256(plan_bytes).hexdigest() != args.expected:
        raise RuntimeError('plan-digest')
    plan = json.loads(plan_bytes)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=False)
    observations = []
    result = {'status': 'failed', 'plan_sha256': args.expected, 'pid': os.getpid(),
              'pgid': os.getpgrp(), 'start_ticks': Path('/proc/self/stat').read_text().split(') ')[1].split()[19],
              'numerical_execution': False, 'image_or_GT_read': False,
              'inherited_PNG_proof_not_rehashed': True}

    def guard(*_):
        memory = dict(row.split() for row in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(row.split() for row in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        oom = {key: int(events[key]) for key in ('oom', 'oom_kill', 'oom_group_kill')}
        conservative = sum(int(memory[key]) for key in ('anon', 'shmem', 'kernel'))
        tmp = os.statvfs('/tmp')
        workspace = os.statvfs(out)
        sample = {'elapsed_s': time.monotonic()-started, 'conservative_bytes': conservative,
                  'forecast_bytes': conservative+(640 << 20), 'oom': oom,
                  'tmp_free': tmp.f_bavail*tmp.f_frsize,
                  'workspace_free': workspace.f_bavail*workspace.f_frsize}
        observations.append(sample)
        if sample['forecast_bytes'] > 15 << 30 or any(oom.values()):
            raise RuntimeError('memory-or-OOM-guard')
        if sample['tmp_free'] < 512 << 20 or sample['workspace_free'] < 128 << 20:
            raise RuntimeError('disk-guard')
        if sample['elapsed_s'] > 25:
            raise RuntimeError('work-clock')

    def sources():
        for item in plan['pins']:
            if sha(item['path']) != item['sha256']:
                raise RuntimeError('source-digest')

    try:
        signal.signal(signal.SIGALRM, guard)
        guard()
        signal.setitimer(signal.ITIMER_REAL, .5, .5)
        sources()
        result['source_pre_held'] = True
        raw = plan['nominal']
        if sha(raw['path']) != raw['sha256'] or Path(raw['path']).stat().st_size != raw['bytes']:
            raise RuntimeError('whole-nominal-seal')
        selected = {}
        lines = 0
        with Path(raw['path']).open('rb') as stream:
            for ordinal, line in enumerate(stream):
                if len(line) > 65536:
                    raise RuntimeError('line-bound')
                lines += 1
                if ordinal not in plan['ordinals']:
                    continue
                row = json.loads(line)
                current, output, local = row['input'], row['output'], row['localPort']
                if current['readOrdinal'] != ordinal or local['readOrdinal'] != ordinal:
                    raise RuntimeError('ordinal-join')
                ids = {feature['id'] for feature in current['features']}
                local_ids = {feature['id'] for feature in local['features']}
                if len(ids) != len(current['features']) or ids != local_ids:
                    raise RuntimeError('feature-ID-join')
                selected[ordinal] = {'ids': ids, 'safe': {
                    'readOrdinal': ordinal, 'line_sha256': hashlib.sha256(line).hexdigest(),
                    'requestSequence': current['requestSequence'],
                    'local_state': local['state'], 'input_features': len(ids),
                    'local_features': len(local_ids), 'phase': output['phase'], 'reason': output['reason'],
                    'counts': output.get('counts'),
                    'match_checks': {key: output.get('checks', {}).get(key) for key in ('matches', 'allCohortScored')}
                        if isinstance(output.get('checks'), dict) else None,
                    'actualPnPCalls': output['actualPnPCalls'],
                    'landmarks': output['landmarks'], 'insertedLandmarks': output['insertedLandmarks'],
                    'prunedAbsentLandmarks': output['prunedAbsentLandmarks'],
                    'sourceCurrentReadOrdinal': (output['sourceCurrent'] or {}).get('readOrdinal'),
                    'lastConsumedReadOrdinal': (output['lastConsumedSource'] or {}).get('readOrdinal'),
                    'pose_present': output['pose'] is not None,
                    'frontend_reason': None, 'frontend_quality': None, 'seed_map_ID_intersection': None}}
        if lines != 601 or sorted(selected) != plan['ordinals']:
            raise RuntimeError('row-denominators')
        result['rows'] = [selected[k]['safe'] for k in plan['ordinals']]
        result['intersections'] = [
            {'ordinals': pair, 'common_input_ID_count': len(set.intersection(*(selected[k]['ids'] for k in pair)))}
            for pair in plan['intersections']]
        result['rows_scanned'] = lines
        if sha(raw['path']) != raw['sha256']:
            raise RuntimeError('nominal-post-seal')
        sources()
        result['source_post_held'] = True
        guard()
        result['status'] = 'passed-count-projection-only'
    except BaseException as error:
        result['error_type'] = type(error).__name__
        result['error'] = str(error)[:120]
        raise
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        result['elapsed_lower_bound_s'] = time.monotonic()-started
        result['resource_observations'] = observations
        result['children_spawned'] = 0
        (out/'result.json').write_text(json.dumps(result, indent=2, sort_keys=True)+'\n')
    print(json.dumps({'status': result['status'], 'rows_scanned': lines,
                      'selected': len(selected), 'elapsed_s': result['elapsed_lower_bound_s']}))


if __name__ == '__main__':
    main()
