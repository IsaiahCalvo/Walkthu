"""MIT. Separate bounded offline comparison, never an app/live qualification."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import resource
import sys
import math
import subprocess
import time
import uuid
sys.path.insert(0,str(Path(__file__).resolve().parent))
from configuration import prepare

HERE = Path(__file__).resolve().parent
LIFECYCLE = HERE
ROOT = HERE.parent.parent
METHODS = ('tracking240','exploratory480')
COUNTS = {'nominal': 601, 'prefix': 101, 'empty': 1, 'frozen': 2}
WHOLE_DEADLINE = None
HOST_FIELDS = {'emission_steady_ns', 'receipt_steady_ns', 'emissionSteadyNs', 'receiptSteadyNs'}


def sha(path):
    if WHOLE_DEADLINE is not None and time.monotonic() >= WHOLE_DEADLINE: raise TimeoutError('whole-hash-deadline')
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(65536), b''):
            if WHOLE_DEADLINE is not None and time.monotonic() >= WHOLE_DEADLINE: raise TimeoutError('whole-hash-deadline')
            digest.update(chunk)
    return digest.hexdigest()


def verify(plan):
    result = {}
    for pin in plan['sources'] + list(plan['runtime'].values()):
        path = Path(pin['path'])
        if not path.is_file() or str(path.resolve()) != pin['realpath'] or path.stat().st_size != pin['bytes'] or sha(path) != pin['sha256']:
            raise ValueError('declared-input-identity')
        result[str(path)] = {'bytes': pin['bytes'], 'sha256': pin['sha256']}
    return result


def logical(value):
    if isinstance(value, list):
        return [logical(item) for item in value]
    if isinstance(value, dict):
        return {key: logical(item) for key, item in value.items() if key not in HOST_FIELDS}
    return value


def rows(path, expected):
    if path.is_symlink() or path.stat().st_size > 64*1024*1024:
        raise ValueError('bounded-regular-raw-file')
    with path.open() as source:
        count = 0
        for line in source:
            if len(line.encode()) > 1024*1024 or count >= expected:
                raise ValueError('raw-record-cap')
            value = json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('nonfinite-json')))
            if type(value['input']['source_camera_index']) is not int or value['input']['source_camera_index'] != count:
                raise ValueError('exact-row-order')
            count += 1
            yield value
        if count != expected:
            raise ValueError('missing-raw-denominator')


def compare(nominal, prefix):
    prefix_rows = iter(rows(prefix, 101))
    matched = 0
    first_difference = None
    # Consume ALL601/101 rows, so matching a truncated prefix cannot pass.
    for index, actual in enumerate(rows(nominal, 601)):
        if index < 101:
            other = next(prefix_rows)
            if logical(actual) != logical(other):
                if first_difference is None:
                    first_difference = index
            else:
                matched += 1
    try:
        next(prefix_rows)
        raise ValueError('extra-prefix-row')
    except StopIteration:
        pass
    return {'expected_prefix': 101, 'matched': matched, 'first_difference_index': first_difference,
            'passed': matched == 101, 'excluded_fields': sorted(HOST_FIELDS),
            'input_and_source_clock_pose_graph_solver_candidates_compared': True}


def factor_inputs(cases):
    result={}
    for name in COUNTS:
        values=[cases[f'{method}-{name}'].get('summary',{}).get('sourceDigest')for method in METHODS]
        result[name+'-same-exact-source-images-clock-IMU']=all(x is not None for x in values)and len(set(values))==1
    return result


def children():
    result = []
    for path in Path('/proc').iterdir():
        if not path.name.isdecimal():
            continue
        try:
            fields = dict(line.split(':', 1) for line in (path/'status').read_text().splitlines() if ':' in line)
            if int(fields['PPid']) == os.getpid():
                result.append(int(path.name))
        except (FileNotFoundError, ProcessLookupError):
            pass
    return result


def reap():
    while True:
        try:
            pid, _status = os.waitpid(-1, os.WNOHANG)
            if not pid:
                return
        except ChildProcessError:
            return


def clean(child):
    # This fresh subreaper creates only the current case. Its current children
    # are owned, including a producer adopted after a failed Node process.
    if child is not None and child.poll() is None:
        os.killpg(child.pid, signal.SIGTERM)
        try:
            child.wait(timeout=1)
        except subprocess.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait(timeout=1)
    reap()
    for pid in children():
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    deadline = time.monotonic()+2
    while time.monotonic() < deadline:
        reap()
        if not children():
            return []
        time.sleep(.02)
    return children()


def build_wrapper(plan,folder,receipt,save,started):
    """One dynamic-raster ingress TU. Exact original cached math/detector/library closure."""
    receipt['build_steps']={name:{'status':'not-executed'}for name in ['node-controls','python-controls','compile-ingress','link','ingress-selftest','authored-native-check']}
    active=None
    def execute(name,argv,cap):
        nonlocal active
        row=receipt['build_steps'][name];row.update(status='pending',command=argv);save();before=time.monotonic();child=None
        remaining=1180-(time.monotonic()-started)-4
        if remaining<=0:raise TimeoutError('no-build-budget')
        with(folder/(name+'.txt')).open('x')as log:
            def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
            child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'})
            row['pid']=child.pid;save()
            try:row['exit_code']=child.wait(timeout=min(cap,remaining))
            except subprocess.TimeoutExpired:row['timed_out']=True
            finally:
                row['remaining_owned']=clean(child)
                try:os.killpg(child.pid,0);row['group_absent']=False
                except ProcessLookupError:row['group_absent']=True
                row['wall_s']=time.monotonic()-before;row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and not row['remaining_owned']and row['group_absent']else'failed';save()
        if row['status']!='passed':raise ValueError('build-or-control-failed')
    if any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-build-input')
    for path,digest in plan['native_closure_sha256'].items():
        if sha(path)!=digest:raise ValueError('original-native-closure-identity')
    for tree,pin in plan['original_source_clean_pins'].items():
        root=Path('/workspace/scratch/basalt-runtime-external')/tree
        if subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True,timeout=5).strip()!=pin or subprocess.check_output(['git','-C',str(root),'status','--porcelain'],text=True,timeout=5):raise ValueError('original-source-clean-pin')
    execute('node-controls',[plan['runtime']['node']['path'],'--experimental-strip-types','--test',str(HERE/'controls.mjs')],60)
    execute('python-controls',[plan['runtime']['python']['path'],'-B','-m','unittest','test_run.py','test_sampler.py','-v'],60)
    obj=folder/'frontend.o';dep=folder/'frontend.d';binary=folder/'basalt_frontend_profiles'
    commands=[[str(binary)if v=='@BINARY@'else str(obj)if v=='@OBJECT@'else str(dep)if v=='@DEPFILE@'else v for v in cmd]for cmd in plan['native_commands']]
    execute('compile-ingress',commands[0],330);execute('link',commands[1],45)
    known={**plan['native_closure_sha256'],**{p['path']:p['sha256']for p in plan['sources']}}
    known.update({str(Path(k).resolve()):v for k,v in list(known.items())})
    receipt['actual_compile_dependencies']={}
    for path in dep.read_text().replace('\\\n',' ').split(':',1)[1].split():
        p=str(Path(path).resolve());digest=sha(p)
        if known.get(p)!=digest:raise ValueError('unfrozen-compile-dependency')
        receipt['actual_compile_dependencies'][p]=digest
    linked=subprocess.check_output(['/usr/bin/ldd',str(binary)],text=True,timeout=5)
    if len(linked)>65536 or'not found'in linked:raise ValueError('linked-runtime-unavailable')
    receipt['actual_dynamic_runtime']={}
    for line in linked.splitlines():
        fields=line.strip().split();p=fields[2]if len(fields)>2 and fields[1]=='=>'else fields[0]if fields and fields[0].startswith('/')else None
        if p:
            digest=sha(p)
            if known.get(p)!=digest and known.get(str(Path(p).resolve()))!=digest:raise ValueError('unfrozen-linked-runtime')
            receipt['actual_dynamic_runtime'][p]=digest
    if not receipt['actual_dynamic_runtime']:raise ValueError('linked-runtime-empty')
    execute('ingress-selftest',[str(binary),'--self-test'],15)
    authored=folder/'authored';authored.mkdir()
    execute('authored-native-check',[plan['runtime']['node']['path'],'--experimental-strip-types',str(HERE/'native-check.mjs'),str(binary),plan['runtime']['calibration']['path'],str(folder/'configuration/variant-16-attempts.json'),str(authored),plan['runtime']['authoredReference']['path']],90)
    receipt['native_authored_check']=json.loads((authored/'native-check-summary.json').read_text())
    if receipt['native_authored_check']['status']!='passed':raise ValueError('actual-authored-native-check-failed')
    result={'path':str(binary),'bytes':binary.stat().st_size,'sha256':sha(binary)};receipt['native_frontend']=result;save();return result


def main():
    started = time.monotonic()
    global WHOLE_DEADLINE
    WHOLE_DEADLINE = started+1200
    cli = argparse.ArgumentParser()
    cli.add_argument('--plan', default=str(LIFECYCLE/'plan.json'))
    cli.add_argument('--plan-sha256', required=True)
    cli.add_argument('--output', required=True)
    cli.add_argument('--build-receipt', required=True)
    cli.add_argument('--build-sha256', required=True)
    args = cli.parse_args()
    folder = Path(args.output).resolve()
    allowed = Path('/tmp/walkthu-basalt-original-native-raster-480-external')
    if folder.parent != allowed or folder.exists() or any(p.is_symlink() for p in (allowed, *allowed.parents)):
        raise ValueError('fresh-dedicated-external-directory')
    folder.mkdir(parents=True)
    receipt = {'id': str(uuid.uuid4()), 'status': 'pending', 'passed': False, 'whole_cap_s': 1200,
               'execution_cap_s': 1180, 'affinity': 'inherited-parent-authorized', 'groundTruthRead': False,
               'all_frame_denominators':1410, 'source_selection':'first601 camera samples at original source cadence; not Android delivery',
               'cases': {f'{method}-{name}': {'status': 'not-executed', 'expected': count} for method in METHODS for name, count in COUNTS.items()},
               'prefix_comparisons': {method: {'status': 'not-executed'} for method in METHODS},
               'nativeQualifiedPositions': 0, 'liveLatencyQualified': False}
    save = lambda: (folder/'receipt.json').write_text(json.dumps(receipt, indent=2, allow_nan=False)+'\n')
    save()
    current = None
    child = None
    plan = None
    try:
        def deadline(_signum, _frame):
            raise TimeoutError('inclusive-execution-deadline')
        def interrupted(_signum, _frame):
            raise InterruptedError('caller-interrupted')
        signal.signal(signal.SIGTERM, interrupted)
        signal.signal(signal.SIGINT, interrupted)
        signal.signal(signal.SIGALRM, deadline)
        signal.alarm(max(1, math.ceil(1180-(time.monotonic()-started))))
        if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
            raise OSError('fresh-subreaper-required')
        receipt['actual_affinity'] = sorted(os.sched_getaffinity(0))
        if sha(args.plan) != args.plan_sha256:
            raise ValueError('caller-plan-identity')
        plan = json.loads(Path(args.plan).read_text())
        if plan['execution_tree'] != str(HERE): raise ValueError('exact-execution-tree')
        receipt['plan_sha256'] = args.plan_sha256
        receipt['source_before'] = verify(plan)
        if children():
            raise ValueError('fresh-supervisor-has-children')
        if sha(args.build_receipt) != args.build_sha256:raise ValueError('actual-native-build-receipt-identity')
        build = json.loads(Path(args.build_receipt).read_text())
        if build.get('status') != 'completed-native-build' or build.get('plan_sha256') != plan['native_frontend_plan_sha256'] or not build.get('source_unchanged') or not build.get('runtime_closure_complete'):raise ValueError('actual-native-build-required')
        receipt['native_build_receipt_sha256'] = args.build_sha256
        native = build['native_frontend']
        if Path(native['path']).stat().st_size != native['bytes'] or sha(native['path']) != native['sha256']:raise ValueError('actual-native-binary-identity')
        for path,digest in build['actual_runtime_sha256'].items():
            if sha(path) != digest:raise ValueError('actual-native-runtime-identity')
        receipt['configuration_preparation'] = prepare(plan['runtime']['config']['path'], folder/'configuration')
        prepared=receipt['configuration_preparation']
        prepared['resource_helper_historical_module_sha256']=prepared.pop('module_sha256')
        prepared['module_sha256']=plan['runtime']['module']['sha256']
        prepared['support_lifecycle_contract']=plan['contract']
        (folder/'configuration/preparation.json').write_text(json.dumps(prepared,indent=2)+'\n')
        receipt['original_cached_native_frontend']=native
        native=build_wrapper(plan,folder,receipt,save,started)
        for method in METHODS:
            for name, count in COUNTS.items():
                current = f'{method}-{name}'
                remaining = 1180-(time.monotonic()-started)
                if remaining <= 5:
                    raise TimeoutError('cumulative-deadline')
                if sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) > 768*1024*1024:
                    raise ValueError('aggregate-external-byte-cap')
                stat = os.statvfs(folder)
                receipt['latest_disk_preflight'] = {'case': current, 'available_bytes': stat.f_bavail*stat.f_frsize,
                                                    'required_bytes': 512*1024**2}
                if stat.f_bavail*stat.f_frsize < 512*1024**2:
                    raise ValueError('disk-reserve')
                if sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) > (768-160)*1024*1024:
                    raise ValueError('conservative-current-case-disk-reservation')
                selected = folder/'configuration'/'variant-16-attempts.json'
                pin_file = folder/(current+'-runtime-pins.json')
                pin_file.write_text(json.dumps({**plan['runtime'], 'selectedConfig': {'path': str(selected), 'sha256': sha(selected)}, 'captureAbiTape': True, 'nativeFrontend': native, 'provider': plan['provider'], 'lifecycleArtifact':plan['lifecycleArtifact']}, indent=2)+'\n')
                case = {'status': 'pending', 'expected': count, 'configuration_sha256': sha(selected), 'maximum_optimizer_attempts': 16}
                receipt['cases'][current] = case
                command = [plan['runtime']['node']['path'], '--max-old-space-size=256', '--experimental-strip-types', str(LIFECYCLE/'case.mjs'), method, name, str(folder/current), str(pin_file)]
                case['command'] = command
                save()
                before = time.monotonic()
                cap = min(remaining-4, {'nominal': 420, 'prefix': 120, 'empty': 40, 'frozen': 40}[name])
                with (folder/(current+'.log')).open('x') as output:
                    def limits():
                        resource.setrlimit(resource.RLIMIT_FSIZE, (64*1024*1024, 64*1024*1024))
                        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
                    child = subprocess.Popen(command, cwd=ROOT, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1'},
                                             stdout=output, stderr=subprocess.STDOUT, start_new_session=True, preexec_fn=limits)
                    try:
                        case['exit_code'] = child.wait(timeout=cap)
                        case['timed_out'] = False
                    except subprocess.TimeoutExpired:
                        case['timed_out'] = True
                        case['exit_code'] = None
                if child.poll() is not None:
                    reap()
                    case['adopted_after_leader_exit'] = children()
                else:
                    case['adopted_after_leader_exit'] = []
                case['remaining_owned'] = clean(child)
                try:
                    os.killpg(child.pid,0); case['group_absent']=False
                except ProcessLookupError: case['group_absent']=True
                child = None
                case['wall_s'] = time.monotonic()-before
                if sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) > 768*1024*1024:
                    raise ValueError('aggregate-external-byte-cap')
                summary_path = folder/current/'summary.json'
                if summary_path.exists():
                    case['summary'] = json.loads(summary_path.read_text())
                    case['summary_sha256'] = sha(summary_path)
                completed = case.get('exit_code') == 0 and not case['timed_out'] and not case['remaining_owned'] and not case['adopted_after_leader_exit'] and case['group_absent'] is True and case.get('summary', {}).get('processed') == count and case.get('summary', {}).get('abiTape', {}).get('status') == 'completed-offline-source-comparison'
                if name in ('empty', 'frozen'):
                    completed = completed and case['summary']['candidates'] == 0 and case['summary']['sourceRejected'] == 1 and case['summary']['hostRetirement']['poisonedAbiReentry'] is False
                case['status'] = 'completed' if completed else 'failed'
                save()
                if case['remaining_owned']:
                    raise RuntimeError('owned-cleanup-failure')
        for method in METHODS:
            if all(receipt['cases'][f'{method}-{name}']['status'] == 'completed' for name in ('nominal', 'prefix')):
                receipt['prefix_comparisons'][method] = {'status': 'completed', **compare(folder/(method+'-nominal')/'raw.jsonl', folder/(method+'-prefix')/'raw.jsonl')}
        receipt['input_comparisons'] = factor_inputs(receipt['cases'])
        old_prefix=Path(plan['prior240_prefix']['path'])
        if sha(old_prefix)!=plan['prior240_prefix']['sha256']:raise ValueError('prior240-prefix-identity')
        left=list(rows(folder/'tracking240-prefix/raw.jsonl',101));right=list(rows(old_prefix,101))
        receipt['prior240_exact_prefix']={'expected':101,'matched':sum(logical(a)==logical(b)for a,b in zip(left,right))}
        receipt['prior240_exact_prefix']['passed']=receipt['prior240_exact_prefix']['matched']==101
        if sha(args.build_receipt) != args.build_sha256:raise ValueError('actual-native-build-receipt-identity')
        if sha(native['path']) != native['sha256']:raise ValueError('actual-native-binary-identity')
        for path,digest in build['actual_runtime_sha256'].items():
            if sha(path) != digest:raise ValueError('actual-native-runtime-identity')
        for path,digest in plan['native_closure_sha256'].items():
            if sha(path)!=digest:raise ValueError('native-build-input-changed')
        receipt['source_after'] = verify(plan)
        receipt['source_unchanged'] = receipt['source_before'] == receipt['source_after']
        receipt['passed'] = receipt['source_unchanged'] and receipt['prior240_exact_prefix']['passed'] and all(receipt['input_comparisons'].values()) and all(case['status'] == 'completed' for case in receipt['cases'].values()) and all(case.get('passed') is True for case in receipt['prefix_comparisons'].values())
        receipt['status'] = 'completed-offline-comparison' if receipt['passed'] else 'failed'
    except BaseException as error:
        receipt['passed'] = False
        receipt['status'] = 'failed'
        receipt['error_type'] = type(error).__name__
        # Retain our bounded static domain reasons without copying a possible
        # JSON exception/payload or unexpected public row into an aggregate.
        receipt['failure_reason'] = str(error) if str(error) in {
            'declared-input-identity', 'caller-plan-identity', 'fresh-supervisor-has-children',
            'cumulative-deadline', 'inclusive-execution-deadline', 'aggregate-external-byte-cap',
            'disk-reserve', 'owned-cleanup-failure'} else 'unclassified-error-no-raw-payload'
        if current and receipt['cases'][current]['status'] == 'pending':
            receipt['cases'][current]['status'] = 'failed'
    finally:
        signal.alarm(0)
        try:
            receipt['remaining_owned'] = clean(child)
        except BaseException as error:
            receipt['remaining_owned'] = None
            receipt['cleanup_error_type'] = type(error).__name__
        try:
            if plan is None or time.monotonic()>=WHOLE_DEADLINE: raise TimeoutError('no-postguard-budget')
            signal.alarm(max(1,math.ceil(WHOLE_DEADLINE-time.monotonic())))
            if 'native' in locals():
                if sha(args.build_receipt) != args.build_sha256:raise ValueError('actual-native-build-receipt-identity')
                if sha(native['path']) != native['sha256']:raise ValueError('actual-native-binary-identity')
                for path,digest in build['actual_runtime_sha256'].items():
                    if sha(path) != digest:raise ValueError('actual-native-runtime-identity')
            for path,digest in plan['native_closure_sha256'].items():
                if sha(path)!=digest:raise ValueError('native-build-input-changed')
            receipt['final_source_after'] = verify(plan)
            receipt['final_source_unchanged'] = receipt.get('source_before') == receipt['final_source_after']
            if not receipt['final_source_unchanged']: receipt['passed']=False;receipt['status']='failed'
        except BaseException as error:
            receipt.update(passed=False,status='failed',final_source_unchanged=None,final_guard_error_type=type(error).__name__)
        finally: signal.alarm(0)
        receipt['elapsed_s'] = time.monotonic()-started
        receipt['timing_limit'] = 'inclusive lower bound through pre/postguards/cleanup; final write observed separately'
        if sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) > 768*1024*1024:
            receipt['passed'] = False; receipt['status'] = 'failed'; receipt['final_disk_cap_exceeded'] = True
        if receipt['remaining_owned'] is None or receipt['remaining_owned'] or receipt['elapsed_s'] > 1200:
            receipt['passed'] = False
            receipt['status'] = 'failed'
        save()
        receipt['post_publication_s'] = time.monotonic()-started
        save()
        if receipt['post_publication_s'] > 1200:
            receipt['passed'] = False; receipt['status'] = 'failed'; save()
    print(json.dumps({'status': receipt['status'], 'elapsed_s': receipt['elapsed_s'], 'output': str(folder)}))
    return 0 if receipt['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
