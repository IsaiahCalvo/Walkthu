"""Read-only post-timeout Ninja/dependency capture; never configures or compiles."""
import json
import os
from pathlib import Path
import re
import stat
import time
import uuid
import build_native as native

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/workspace/scratch/openvins-calibration-external')
CACHE = EXTERNAL / 'build-attempts/8b1ddb82-c6b5-4feb-9a62-7e74a5aaf1d4/build'


def path_identity(path):
    path = Path(os.path.abspath(path))
    if not path.is_file():
        raise ValueError('Dependency is not an existing regular file')
    links = []
    # Resolve every encountered path component, not only a final symlink.
    pending = list(path.parts[1:]); current = Path('/')
    count = 0
    while pending:
        current = current / pending.pop(0)
        if current.is_symlink():
            count += 1
            if count > 40:
                raise ValueError('Dependency symlink loop')
            target = os.readlink(current)
            links.append({'path': str(current), 'target': target})
            resolved = Path(target) if os.path.isabs(target) else current.parent / target
            pending = list(Path(os.path.abspath(resolved)).parts[1:]) + pending
            current = Path('/')
    resolved = path.resolve(strict=True)
    if not stat.S_ISREG(resolved.stat().st_mode):
        raise ValueError('Resolved dependency is not regular')
    return {'resolved': str(resolved), 'sha256': native.sha(resolved), 'bytes': resolved.stat().st_size, 'symlinks': links}


def parse_deps(text):
    records = {}; current = None
    for line in text.splitlines():
        if not line: continue
        if line.startswith('    '):
            if current is None: raise ValueError('Dependency without object')
            records[current]['paths'].append(line[4:])
        else:
            match = re.fullmatch(r'(.+): #deps ([0-9]+), deps mtime ([0-9]+) \((VALID|STALE)\)', line)
            if not match or match[1] in records: raise ValueError('Malformed/duplicate object dependency record')
            current = match[1]
            records[current] = {'declared_count': int(match[2]), 'object_mtime_ns': int(match[3]), 'status': match[4], 'paths': []}
    for row in records.values():
        if row['status'] != 'VALID' or len(row['paths']) != row['declared_count'] or len(set(row['paths'])) != len(row['paths']):
            raise ValueError('Stale/incomplete/duplicate dependency closure')
    return records


def main():
    started = time.monotonic()
    output = EXTERNAL / ('resume-inputs-' + str(uuid.uuid4()))
    output.mkdir()
    result = {'scope': 'Read-only post-original-build dependency capture; no historical header attestation or compiler/data', 'status': 'pending', 'processes': []}
    receipt = output / 'capture.json'
    receipt.write_text(json.dumps(result, indent=2)+'\n')
    old = native.MAX_LOG_BYTES, native.MAX_BUILD_BYTES
    try:
        partial = json.loads((HERE / 'results/native-timeout-partial-inventory.json').read_text())
        prior_wall = sum(json.loads(p.read_text())['wall_s'] for p in EXTERNAL.glob('resume-inputs-*/capture.json') if p != receipt)
        if prior_wall + time.monotonic()-started >= 60: raise ValueError('Aggregate metadata capture allowance exhausted')
        for row in partial['objects']:
            if native.sha(CACHE / row['path']) != row['sha256']: raise ValueError('Completed object changed before dependency capture')
        for name, digest in partial['build_descriptor_files'].items():
            if native.sha(CACHE / name) != digest: raise ValueError('Original cached descriptor changed')
        before_deps = native.sha(CACHE / '.ninja_deps')
        native.MAX_LOG_BYTES, native.MAX_BUILD_BYTES = 8*1024**2, 2*1024**3
        for name, arguments in [('deps', ['-t', 'deps']), ('plan', ['-n', '-v', 'walkthu_calibration_driver'])]:
            command = [str(native.NINJA), '-C', str(CACHE)] + arguments
            evidence = native.bounded_process(command, output / (name+'.txt'), min(started+55-prior_wall,time.monotonic()+9), CACHE, os.environ.copy())
            result['processes'].append(evidence)
            if evidence['wall_s']>10: raise ValueError('Read-only query exceeded inclusive10s')
            receipt.write_text(json.dumps(result,indent=2)+'\n')
        deps = parse_deps((output/'deps.txt').read_text())
        expected = {row['path'] for row in partial['objects']}
        if set(deps) != expected: raise ValueError('Dependency objects differ from27 completed target objects')
        identities = {}
        for row in deps.values():
            for name in row['paths']:
                if prior_wall + time.monotonic()-started > 55: raise ValueError('Capture deadline')
                full = Path(name) if Path(name).is_absolute() else CACHE/name
                key = str(Path(os.path.abspath(full)))
                if key not in identities: identities[key] = path_identity(full)
        # Freeze the standard include supersets for as-yet-uncompiled units.
        # Any later dependency outside these/source/prefix pins fails closed.
        system_roots = [Path(x) for x in ('/usr/include/c++/14','/usr/include/x86_64-linux-gnu',
                        '/usr/lib/gcc/x86_64-linux-gnu/14/include','/usr/include/linux','/usr/include/asm-generic')]
        system_files = {str(p) for root in system_roots for p in root.rglob('*') if p.is_file()}
        system_files.update(str(p) for p in Path('/usr/include').iterdir() if p.is_file())
        for name in sorted(system_files):
            if prior_wall + time.monotonic()-started > 55: raise ValueError('Capture deadline')
            if name not in identities: identities[name] = path_identity(name)
        (output/'header-closure.json').write_text(json.dumps({'objects':deps,'files':identities,
                           'system_roots':list(map(str,system_roots)),'system_top':'/usr/include',
                           'system_include_file_set':sorted(system_files)},indent=2)+'\n')
        if native.sha(CACHE/'.ninja_deps') != before_deps: raise ValueError('Ninja dependency database changed during read-only capture')
        result.update(status='captured-needs-source-review',cache=str(CACHE),ninja_deps_sha256=before_deps,
                      recorded_object_count=len(deps),unique_dependency_files=len(identities),
                      dependency_bytes=sum(x['bytes'] for x in identities.values()),header_closure=str(output/'header-closure.json'),header_closure_sha256=native.sha(output/'header-closure.json'),
                      historical_header_attestation=False,source_profile_qualified=False)
    except native.ProcessFailure as error:
        result['processes'].append(error.evidence);result.update(status='failed',failure=str(error))
    except Exception as error:
        result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        native.MAX_LOG_BYTES,native.MAX_BUILD_BYTES=old
        result['wall_s']=time.monotonic()-started
        result['prior_capture_wall_s']=locals().get('prior_wall',0)
        result['within_60s']=result['wall_s']+result['prior_capture_wall_s']<=60
        if not result['within_60s']:result.update(status='failed',failure='Inclusive60s metadata capture exceeded')
        result['program_sha256']=native.sha(__file__)
        receipt.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
        print(json.dumps({'receipt':str(receipt),'status':result['status'],'sha256':native.sha(receipt)}))
    return 0 if result['status']=='captured-needs-source-review' else 1

if __name__=='__main__':raise SystemExit(main())
