# SPDX-License-Identifier: MIT
"""Fixed public CSV header prefixes only; partial sensor bytes stay external.

No matcher/reference values are evaluated. This cannot validate whole-member CRC
or SHA and never describes a compressed prefix as a complete source acquisition.
"""
import csv
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import struct
import sys
import time
import urllib.request
import zlib
from uav_source import textual_header


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for b in iter(lambda: f.read(32768), b''):
            h.update(b)
    return h.hexdigest()


def memory():
    root = Path('/sys/fs/cgroup')
    stat = dict(row.split() for row in (root / 'memory.stat').read_text().splitlines())
    events = dict(row.split() for row in (root / 'memory.events').read_text().splitlines())
    return {'anon_shmem_kernel': sum(int(stat[x]) for x in ('anon', 'shmem', 'kernel')),
            'ceiling': min(15 * 1024**3, int((root / 'memory.max').read_text())),
            **{x: int(events[x]) for x in ('oom', 'oom_kill', 'oom_group_kill')}}


def main():
    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024**2, 128 * 1024**2))
    resource.setrlimit(resource.RLIMIT_CPU, (10, 10))
    os.sched_setaffinity(0, {0})
    plan_path, expected, output = sys.argv[1:]
    output = Path(output)
    output.mkdir()
    started = time.monotonic()
    receipt = {'status': 'failed', 'plan_sha256': expected, 'initial': memory(), 'members': [],
               'source_pre_held': False, 'source_post_held': False,
               'whole_member_crc_validated': False, 'actual_matcher_or_pose_evaluation': False}
    error = None

    def timeout(signum, frame):
        raise TimeoutError('whole work deadline')

    signal.signal(signal.SIGALRM, timeout)
    signal.signal(signal.SIGTERM, timeout)
    signal.alarm(18)
    plan = None

    def guard():
        if sha(plan_path) != expected:
            raise ValueError('frozen plan changed')
        for pin in plan['pins']:
            if Path(pin['path']).stat().st_size != pin['bytes'] or sha(pin['path']) != pin['sha256']:
                raise ValueError('source/tool/metadata pin changed')
        m = memory()
        if m['anon_shmem_kernel'] + 512 * 1024**2 + 1024**3 >= m['ceiling']:
            raise RuntimeError('fresh active-browser other512MiB plus1GiB floor admission')
        if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 > 128 * 1024**2:
            raise RuntimeError('owner RSS budget')
        if os.statvfs(output).f_bavail * os.statvfs(output).f_frsize < 512 * 1024**2:
            raise RuntimeError('output filesystem reserve')

    def read_range(start, count):
        guard()
        request = urllib.request.Request(plan['url'], headers={'Range': f'bytes={start}-{start+count-1}',
                                                              'Accept-Encoding': 'identity'})
        with urllib.request.urlopen(request, timeout=5) as response:
            if response.status != 206 or response.headers.get('Content-Range') != f'bytes {start}-{start+count-1}/{plan["archive_bytes"]}':
                raise ValueError('server ignored exact bounded Range; no full-body fallback')
            data = response.read(count + 1)
            if len(data) != count:
                raise ValueError('range response length mismatch')
        guard()
        return data

    try:
        plan = json.loads(Path(plan_path).read_text())
        guard()
        receipt['source_pre_held'] = True
        for number, member in enumerate(plan['members']):
            local = read_range(member['offset'], 30)
            fields = struct.unpack('<4s5H3I2H', local)
            signature, version, flags, method, _, _, crc, compressed, expanded, name_len, extra_len = fields
            if (signature != b'PK\x03\x04' or flags != member['flags'] or method != 8
                    or crc != member['crc32'] or compressed != member['compressed']
                    or expanded != member['uncompressed'] or name_len > 512 or extra_len > 4096):
                raise ValueError('local header differs from sealed central directory')
            prefix = read_range(member['offset'] + 30, name_len + extra_len + 16384)
            if prefix[:name_len].decode('utf-8') != member['name']:
                raise ValueError('exact member name mismatch')
            compressed_prefix = prefix[name_len + extra_len:]
            # Payload is deliberately partial, so no .flush() or complete CRC claim.
            decoder = zlib.decompressobj(-15)
            raw_prefix = decoder.decompress(compressed_prefix, 65536)
            # Preserve partial sensor-containing bytes externally even if the
            # source header is refused. Never print rejected numeric first rows.
            (output / f'member-{number}-compressed-prefix.bin').write_bytes(compressed_prefix)
            observation = {'name': member['name'],
                'compressed_prefix_bytes': len(compressed_prefix),
                'compressed_prefix_sha256': hashlib.sha256(compressed_prefix).hexdigest(),
                'expanded_prefix_bytes': len(raw_prefix), 'decoder_reached_eof': decoder.eof,
                'scope': 'partial compressed source prefix only; no complete-member hash/CRC'}
            receipt['members'].append(observation)
            if b'\n' not in raw_prefix:
                raise ValueError('header not present inside fixed prefix cap')
            try:
                header = raw_prefix.split(b'\n', 1)[0].decode('utf-8-sig').rstrip('\r')
            except UnicodeError:
                observation['rejected_encoding'] = True
                raise ValueError('header encoding refused') from None
            columns, bad = textual_header(header)
            observation.update({'header_sha256': hashlib.sha256(header.encode()).hexdigest(),
                                'header_field_count': len(next(csv.reader([header]))),
                                'rejected_column_classes': bad})
            if bad:
                raise ValueError('bounded header schema')
            observation['header_columns'] = columns
            observation['empty_column_indices'] = [i for i, name in enumerate(columns) if not name.strip()]
        guard()
        receipt['source_post_held'] = True
        receipt['status'] = 'passed'
    except BaseException as exc:
        error = type(exc).__name__ + ': ' + str(exc)
    finally:
        signal.alarm(0)
        try:
            if sha(plan_path) != expected or any(Path(p['path']).stat().st_size != p['bytes'] or sha(p['path']) != p['sha256'] for p in plan['pins']):
                raise ValueError('final source/tool/metadata pin mismatch')
            receipt['source_final_held'] = True
        except BaseException:
            receipt['source_final_held'] = False
            receipt['status'] = 'failed'
        receipt.update({'error': error, 'final': memory(), 'seconds': time.monotonic() - started,
                        'peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024,
                        'python_version': sys.version,
                        'limits': 'own128MiB AS/RSS, CPU0/10CPU-s/18work-s/outer20s; fixed plan member count only, one16KiB compressed payload prefix and30B local header per member; each expands at most64KiB; output<1MiB; no retry'})
        receipt['oom_deltas'] = {x: receipt['final'][x] - receipt['initial'][x]
                                 for x in ('oom', 'oom_kill', 'oom_group_kill')}
        if any(receipt['oom_deltas'].values()) or receipt['seconds'] >= 20:
            receipt['status'] = 'failed'
        path = output / 'receipt.json'
        with path.open('x') as f:
            json.dump(receipt, f, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        print(json.dumps({'status': receipt['status'], 'receipt_sha256': sha(path), 'error': error,
                          'seconds': receipt['seconds']}))
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
