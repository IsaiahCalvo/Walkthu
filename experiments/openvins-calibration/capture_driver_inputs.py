"""Read-only metadata capture for the separately reviewed driver-only proposal."""
import argparse
import json
import os
import shlex
from pathlib import Path
import time
import uuid
import build_native as native
from capture_resume_inputs import parse_deps, path_identity
from resume_contract import compilation_commands, parse_plan
from resume_native import continuation_history_wall

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/workspace/scratch/openvins-calibration-external')
CACHE = EXTERNAL/'build-attempts/8b1ddb82-c6b5-4feb-9a62-7e74a5aaf1d4/build'
DRIVER_OBJECT = 'CMakeFiles/walkthu_calibration_driver.dir/walkthu_calibration_driver.cpp.o'
LIBRARY = 'libov_msckf_lib.so'
# The original library link dependency record does not include executable startup.
# These exact existing GCC/glibc CRT inputs are a predeclared, small extra superset.
EXTRA_LINK_INPUTS = tuple(Path(p) for p in (
    '/usr/lib/x86_64-linux-gnu/Scrt1.o', '/usr/lib/x86_64-linux-gnu/crt1.o',
    '/usr/lib/x86_64-linux-gnu/crti.o', '/usr/lib/x86_64-linux-gnu/crtn.o',
    '/usr/lib/x86_64-linux-gnu/libc_nonshared.a', '/usr/lib/x86_64-linux-gnu/libc.so',
    '/usr/lib/x86_64-linux-gnu/libpthread.a',
    '/usr/lib/gcc/x86_64-linux-gnu/14/crtbegin.o', '/usr/lib/gcc/x86_64-linux-gnu/14/crtbeginS.o',
    '/usr/lib/gcc/x86_64-linux-gnu/14/crtend.o', '/usr/lib/gcc/x86_64-linux-gnu/14/crtendS.o',
    '/usr/lib/gcc/x86_64-linux-gnu/14/libgcc.a', '/usr/lib/gcc/x86_64-linux-gnu/14/libgcc_eh.a',
    '/usr/lib/gcc/x86_64-linux-gnu/14/libgcc_s.so'))


def action_records(cache):
    result = {}
    for line in (cache/'.ninja_log').read_text().splitlines():
        if line.startswith('#'): continue
        fields = line.split('\t')
        if len(fields) != 5 or fields[3] in result: raise ValueError('Malformed/duplicate Ninja action')
        result[fields[3]] = fields
    return result


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--deps', type=Path, required=True)
    args = parser.parse_args(); started = time.monotonic()
    parent = EXTERNAL/'driver-inputs'; parent.mkdir(exist_ok=True)
    root = parent/str(uuid.uuid4()); root.mkdir(); path = root/'capture.json'
    result = {'status':'pending','scope':'Current cache metadata only; no compiler/runtime/public data', 'processes':[]}
    path.write_text(json.dumps(result,indent=2)+'\n'); prior = None
    old = native.MAX_LOG_BYTES,native.MAX_BUILD_BYTES
    try:
        prior = continuation_history_wall([json.loads(p.read_text()) for p in parent.glob('*/capture.json') if p != path])
        def check():
            if prior + time.monotonic()-started >= 55: raise ValueError('Read-only aggregate preparation allowance exhausted')
        check()
        partial = json.loads((HERE/'results/resume-actual-partial-artifacts.json').read_text())
        expected = {row['path'] for row in partial['objects']}
        if len(expected)!=35: raise ValueError('Expected exactly35 cached objects')
        for row in partial['objects']:
            check()
            if native.sha(CACHE/row['path'])!=row['sha256']: raise ValueError('Cached object changed')
        if native.sha(CACHE/LIBRARY)!=partial['library']['sha256']: raise ValueError('Original linked library changed')
        for name,digest in partial['current_descriptors'].items():
            if native.sha(CACHE/name)!=digest: raise ValueError('Cache descriptor changed')
        deps = parse_deps(args.deps.read_text())
        if set(deps)!=expected|{LIBRARY}: raise ValueError('Expected35 object records plus genuine library link record')
        baseline = json.loads(Path(json.loads((HERE/'resume-freeze.json').read_text())['header_closure']).read_text())
        identities = {}
        paths = {str(Path(os.path.abspath(Path(name) if Path(name).is_absolute() else CACHE/name)))
                 for row in deps.values() for name in row['paths']}
        paths.update(baseline['files']); paths.update(map(str,EXTRA_LINK_INPUTS)); paths.add(str(CACHE/LIBRARY)); paths.add(shlex.split(compilation_commands(CACHE)[DRIVER_OBJECT])[-1])
        for name in sorted(paths):
            check(); identities[name] = path_identity(name)
        native.MAX_LOG_BYTES,native.MAX_BUILD_BYTES = 8*1024**2,2*1024**3
        command = [str(native.NINJA),'-C',str(CACHE),'-n','-v','walkthu_calibration_driver']
        evidence = native.bounded_process(command,root/'plan.txt',min(started+55-prior,time.monotonic()+9),CACHE,os.environ.copy())
        result['processes'].append(evidence)
        if evidence['wall_s']>10: raise ValueError('Inclusive dry-run query exceeds10seconds')
        plan = parse_plan((root/'plan.txt').read_text(),compilation_commands(CACHE),{DRIVER_OBJECT,'walkthu_calibration_driver'},CACHE)
        for name,digest in partial['current_descriptors'].items():
            if native.sha(CACHE/name)!=digest: raise ValueError('Read-only query changed cache descriptor')
        closure = {'compile_records':{name:deps[name] for name in sorted(expected)},
                   'link_records':{LIBRARY:deps[LIBRARY]},'files':identities,
                   'system_roots':baseline['system_roots'],'system_top':baseline.get('system_top','/usr/include'),
                   'system_include_file_set':baseline['system_include_file_set'],
                   'extra_link_inputs':list(map(str,EXTRA_LINK_INPUTS)),
                   'historical_cached_header_attestation':False,'historical_link_input_attestation':False}
        closure_path = root/'closure.json'; closure_path.write_text(json.dumps(closure,indent=2)+'\n')
        result.update(status='captured-needs-independent-source-review',cache=str(CACHE),
                      closure=str(closure_path),closure_sha256=native.sha(closure_path),
                      saved_deps_text_sha256=native.sha(args.deps),pending_commands=plan,
                      cache_descriptors=partial['current_descriptors'],cached_action_records=action_records(CACHE),
                      object_count=len(expected),link_record_count=1,library_link_dependency_count=deps[LIBRARY]['declared_count'],
                      unique_current_files=len(identities),historical_cached_header_attestation=False,
                      historical_link_input_attestation=False)
    except native.ProcessFailure as error:
        result['processes'].append(error.evidence); result.update(status='failed',failure=str(error))
    except Exception as error: result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        native.MAX_LOG_BYTES,native.MAX_BUILD_BYTES = old
        result['wall_s'] = time.monotonic()-started; result['prior_capture_wall_s']=prior
        result['within_60s'] = prior+result['wall_s']<=60 if prior is not None else None
        if result['within_60s'] is not True: result['status']='failed'
        result['program_sha256']=native.sha(__file__)
        path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
        print(json.dumps({'receipt':str(path),'status':result['status'],'sha256':native.sha(path)}))
    return 0 if result['status']=='captured-needs-independent-source-review' else 1

if __name__=='__main__': raise SystemExit(main())
