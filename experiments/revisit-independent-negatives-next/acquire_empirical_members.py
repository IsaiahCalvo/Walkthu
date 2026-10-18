# SPDX-License-Identifier: MIT
"""Fixed complete public members, separated feature-before-reference phases.

Acquisition treats all expanded content as opaque bytes. No CSV, magnetic value,
optical pose, calibration parameter or matcher is parsed/applied by this program.
"""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import sys
import time
import urllib.request
from empirical_inventory_gate import FEATURE_IDS, REFERENCE_IDS, validate_reference_gate
from empirical_source_stream import local_header, stream_member


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError('redirect refused; exact phase request ceiling')


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(32768), b''):
            h.update(block)
    return h.hexdigest()


def bounded_gate_body(path):
    """Check size before allocating any external gate JSON body."""
    with Path(path).open('rb') as stream:
        if os.fstat(stream.fileno()).st_size > 8 * 1024**2:
            raise ValueError('reference gate input exceeds bounded body contract')
        data = stream.read(8 * 1024**2 + 1)
    if len(data) > 8 * 1024**2:
        raise ValueError('reference gate input grew beyond bounded body contract')
    return data


def memory():
    root = Path('/sys/fs/cgroup')
    stat = dict(x.split() for x in (root / 'memory.stat').read_text().splitlines())
    events = dict(x.split() for x in (root / 'memory.events').read_text().splitlines())
    fields = ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')
    return {'accounting': '+'.join(fields), 'actual_accounted': sum(int(stat[k]) for k in fields),
            'raw_memory_current': int((root / 'memory.current').read_text()),
            'all_memory_stat': {k: int(v) for k, v in stat.items()},
            'ceiling': min(15 * 1024**3, int((root / 'memory.max').read_text())),
            **{k: int(events[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')}}


def epoch(pid):
    try:
        fields = (Path('/proc') / str(pid) / 'stat').read_text().rsplit(')', 1)[1].split()
        return {'pid': pid, 'start': fields[19], 'ppid': int(fields[1]), 'pgid': int(fields[2])}
    except FileNotFoundError:
        return None


def main():
    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024**2, 128 * 1024**2))
    resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
    os.sched_setaffinity(0, {0})
    planfile, expected, phase, output = sys.argv[1:]
    if phase not in ('features', 'references'):
        raise ValueError('explicit fixed acquisition phase required')
    output = Path(output)
    if not output.resolve().is_relative_to(Path('/dev/shm')):
        raise ValueError('fresh raw output must be under /dev/shm; preserve scarce TMP')
    output.mkdir()
    started = time.monotonic()
    record = {'status': 'failed', 'phase': phase, 'plan_sha256': expected, 'members': [],
              'initial': memory(), 'content_parsed': False, 'optical_rows_parsed': False,
              'metric_scoring_allowed': False, 'physical_FPR': None,
              'automaticFixAuthorized': False, 'entry_epochs': []}
    pid = os.getpid()
    for _ in range(3):
        row = epoch(pid)
        if row is None:
            break
        record['entry_epochs'].append(row)
        pid = row['ppid']
    plan, error = None, None

    def interrupted(signum, frame):
        raise TimeoutError('fixed phase work deadline')

    signal.signal(signal.SIGALRM, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    signal.alarm(45)

    def source_guard():
        if sha(planfile) != expected:
            raise ValueError('frozen phase plan changed')
        for pin in plan['pins'] + plan.get('reference_gate_pins', []):
            if Path(pin['path']).stat().st_size != pin['bytes'] or sha(pin['path']) != pin['sha256']:
                raise ValueError('phase source/tool/metadata pin changed')

    def guard():
        m = memory()
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise RuntimeError('fresh root sibling-growth forecast required; no stale default')
        if m['actual_accounted'] + 128 * 1024**2 + 192 * 1024**2 + growth + 1024**3 >= m['ceiling']:
            raise RuntimeError('fresh own128MiB/raw-output192MiB/other-growth/inside1GiB/global15 admission')
        if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 > 128 * 1024**2:
            raise RuntimeError('owner RSS cap')
        free = os.statvfs(output).f_bavail * os.statvfs(output).f_frsize
        if free < 512 * 1024**2:
            raise RuntimeError('512MiB filesystem reserve')
        written = sum(p.stat().st_size for p in output.iterdir() if p.is_file())
        if written > 192 * 1024**2:
            raise RuntimeError('192MiB total source-output cap')
        if time.monotonic() - started > 45:
            raise TimeoutError('45s work bound')

    opener = urllib.request.build_opener(NoRedirect)

    def response(start, size):
        guard()
        req = urllib.request.Request(plan['url'], headers={'Range': f'bytes={start}-{start+size-1}',
                                                        'Accept-Encoding': 'identity'})
        result = opener.open(req, timeout=5)
        if result.status != 206 or result.headers.get('Content-Range') != f'bytes {start}-{start+size-1}/{plan["archive_bytes"]}':
            result.close()
            raise ValueError('ignored exact Range; no full-body fallback')
        return result

    try:
        plan = json.loads(Path(planfile).read_text())
        source_guard()
        record['source_pre_held'] = True
        if tuple(m['id'] for m in plan['members']) != FEATURE_IDS + REFERENCE_IDS:
            raise ValueError('only fixed test2/test3 Maggie+BBG inventory admitted')
        if phase == 'references':
            # No HTTP response, source body or optical stream is opened before this.
            inputs = plan.get('reference_gate_inputs')
            if not isinstance(inputs, dict) or not plan.get('reference_gate_pins'):
                raise ValueError('new pinned actual feature receipt/inventory/seal plan required')
            if set(inputs) != {'feature_receipt', 'inventory', 'seal'} or set(inputs.values()) != {p['path'] for p in plan['reference_gate_pins']}:
                raise ValueError('all and only actual receipt/inventory/seal bodies must be pinned')
            producer = plan.get('qualified_feature_producer_pin_path')
            producer_pins = [p for p in plan['pins'] if p['path'] == producer]
            if len(producer_pins) != 1:
                raise ValueError('future qualified feature-producer body must be pinned in reference plan')
            for pin in plan['reference_gate_pins']:
                if Path(pin['path']).stat().st_size != pin['bytes'] or sha(pin['path']) != pin['sha256']:
                    raise ValueError('actual pre-reference seal inputs changed')
            seal = bounded_gate_body(inputs['seal'])
            if json.loads(seal).get('producer_source_sha256') != producer_pins[0]['sha256']:
                raise ValueError('closed inventory must bind the exact reviewed producer source')
            record['feature_only_gate'] = validate_reference_gate(
                bounded_gate_body(inputs['feature_receipt']), bounded_gate_body(inputs['inventory']), seal)
        ids = FEATURE_IDS if phase == 'features' else REFERENCE_IDS
        members = [m for m in plan['members'] if m['id'] in ids]
        needed = sum(m['compressed'] + m['uncompressed'] for m in members) + 1024**2
        if os.statvfs(output).f_bavail * os.statvfs(output).f_frsize < needed + 512 * 1024**2:
            raise RuntimeError('complete fixed phase bytes plus reserve do not fit')
        guard()
        for member in members:
            source_guard()
            with response(member['offset'], 30) as first:
                local = first.read(31)
            name_len, extra_len = local_header(local, member)
            with response(member['offset'] + 30, name_len + extra_len + member['compressed']) as body:
                prefix = body.read(name_len + extra_len)
                if len(prefix) != name_len + extra_len or prefix[:name_len].decode('utf-8') != member['name']:
                    raise ValueError('exact member identity mismatch')
                compressed = output / (member['id'] + '.deflate')
                expanded = output / (member['id'] + '.csv')
                with compressed.open('xb') as zipped, expanded.open('xb') as raw:
                    evidence = stream_member(body, zipped, raw, member, guard)
                    if body.read(1):
                        raise ValueError('bytes beyond exact Range length')
                    for sink in (zipped, raw):
                        sink.flush()
                        os.fsync(sink.fileno())
                record['members'].append({'id': member['id'], 'name': member['name'], **evidence})
                os.chmod(compressed, 0o444)
                os.chmod(expanded, 0o444)
        source_guard()
        guard()
        record['source_post_held'] = True
        record['status'] = 'passed'
    except BaseException as exc:
        error = type(exc).__name__ + ': ' + str(exc)
    finally:
        signal.alarm(0)
        try:
            source_guard()
            record['source_final_held'] = True
        except BaseException:
            record['source_final_held'] = False
            record['status'] = 'failed'
        record.update({'error': error, 'final': memory(), 'seconds': time.monotonic() - started,
                       'peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024,
                       'python_version': sys.version,
                       'scope': 'two fixed complete members per phase; opaque CRC/SHA/EOF only; no whole-archive hash'})
        complete = {m['id'] for m in record['members']}
        record['preserved_source_files'] = [{'name': p.name, 'bytes': p.stat().st_size,
            'member_integrity_verified': p.stem in complete}
            for p in output.iterdir() if p.suffix in ('.csv', '.deflate')]
        record['oom_deltas'] = {k: record['final'][k] - record['initial'][k]
                                for k in ('oom', 'oom_kill', 'oom_group_kill')}
        if any(record['oom_deltas'].values()) or record['seconds'] >= 50:
            record['status'] = 'failed'
        dest = output / 'receipt.json'
        with dest.open('x') as f:
            json.dump(record, f, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        print(json.dumps({'status': record['status'], 'receipt_sha256': sha(dest), 'error': error}))
    return 0 if record['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
