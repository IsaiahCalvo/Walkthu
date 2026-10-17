"""Independent outer owner: pre/postverification and publication are CHILD I/O.

No magnetic/reference body or NumPy package is opened by this supervisor.
The receipt is provisional evidence; terminal + actual exit are mandatory.
"""
import argparse
import base64
import ctypes
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
OUTPUT = Path('/workspace/scratch/learned-revisit-support-actual-output-v4')
MIB = 1024**2

BOOTSTRAP = r'''
import json,os,pathlib,sys
root=pathlib.Path(sys.argv[1]); output=pathlib.Path(sys.argv[2])
if any(p.is_symlink() for p in (root,*root.parents)):raise RuntimeError('output ancestor symlink')
root.mkdir(exist_ok=True)
if not (root/'.gitignore').exists():(root/'.gitignore').write_text('*\n!.gitignore\n')
with (root/'outer-one-shot.claim').open('x') as f:f.write(output.name+'\n');f.flush();os.fsync(f.fileno())
output.mkdir()
print(json.dumps({'outer_bootstrap_ready':True}),flush=True)
if os.read(sys.stdin.fileno(),3)!=b'GO\n':raise RuntimeError('no fresh outer admission credit')
os.execv(sys.argv[3],sys.argv[3:])
'''

# Publication itself is an independently bounded owned child, including receipt
# validation, hashes, durable log/receipt writes and fsync. No supervisor disk
# write is needed after this child terminates.
PUBLISH = r'''
import base64, hashlib, json, os, pathlib, sys
v=json.load(sys.stdin); root=pathlib.Path(v.pop('publication_root')); log=base64.b64decode(v.pop('log_b64'))
root.mkdir(parents=True,exist_ok=True)
with (root/'inner.log').open('xb') as f:f.write(log);f.flush();os.fsync(f.fileno())
v['inner_log_sha256']=hashlib.sha256(log).hexdigest()
v['inner_receipt_verified']=False
if v['job_passed']:
    try:
        terminal=json.loads(log.decode().strip().splitlines()[-1]); p=pathlib.Path(terminal['receipt'])
        if not p.resolve().is_relative_to(root.parent.resolve()):raise ValueError('foreign inner receipt')
        body=p.read_bytes(); inner=json.loads(body)
        if hashlib.sha256(body).hexdigest()!=terminal['sha256'] or inner['status']!='passed' or inner['child_exit']!=0 or not inner['source_unchanged']:raise ValueError('inner receipt failed')
        v['inner_receipt_verified']=True;v['inner_receipt']=str(p);v['inner_receipt_sha256']=terminal['sha256']
    except BaseException as e:v['job_passed']=False;v['inner_receipt_error']=type(e).__name__
v['status']='evidence-published-final-owner-tail-pending'
p=root/'receipt.json'
with p.open('x') as f:json.dump(v,f,sort_keys=True,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
body=p.read_bytes()
print(json.dumps({'receipt':str(p),'sha256':hashlib.sha256(body).hexdigest(),'job_passed':v['job_passed'],'inner_receipt_verified':v['inner_receipt_verified']}),flush=True)
'''


def owned_rows(children):
    groups = {c.pid for c in children}
    all_rows = []
    for path in Path('/proc').iterdir():
        if not path.name.isdigit():
            continue
        try:
            body = (path/'stat').read_text(); fields = body[body.rfind(')')+2:].split()
            all_rows.append({'pid': int(path.name), 'state': fields[0], 'ppid': int(fields[1]),
                             'group': int(fields[2]), 'start': fields[19]})
        except (FileNotFoundError, ProcessLookupError):
            pass
    owned = {r['pid'] for r in all_rows if r['ppid'] == os.getpid() or r['group'] in groups}
    while True:
        expanded = owned | {r['pid'] for r in all_rows if r['ppid'] in owned}
        if expanded == owned:
            break
        owned = expanded
    return [r for r in all_rows if r['pid'] in owned]


def reap(children):
    leaders = {c.pid for c in children}
    for child in children:
        child.poll()  # Popen owns its leader's actual exit status.
    for row in owned_rows(children):
        if row['ppid'] == os.getpid() and row['pid'] not in leaders:
            try:
                os.waitpid(row['pid'], os.WNOHANG)
            except (ChildProcessError, ProcessLookupError):
                pass


def cleanup(children, deadline):
    reap(children); initial = owned_rows(children)
    for sig, allowance in ((signal.SIGTERM, 1), (signal.SIGKILL, 6)):
        for row in owned_rows(children):
            try:
                body = Path(f"/proc/{row['pid']}/stat").read_text()
                if body[body.rfind(')')+2:].split()[19] == row['start']:
                    os.kill(row['pid'], sig)
            except (FileNotFoundError, ProcessLookupError):
                pass
        until = min(deadline, time.monotonic()+allowance)
        while time.monotonic() < until:
            reap(children)
            if not owned_rows(children):
                break
            time.sleep(.025)
    reap(children)
    return {'initial': initial, 'remaining': owned_rows(children)}


def enable_subreaper():
    libc = ctypes.CDLL(None, use_errno=True); value = ctypes.c_int()
    if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(value), 0, 0, 0) != 0 or value.value != 1:
        raise RuntimeError('outer subreaper unavailable')


def child_limits():
    os.sched_setaffinity(0, {1})
    def narrow(kind, ceiling):
        hard = resource.getrlimit(kind)[1]
        value = ceiling if hard == resource.RLIM_INFINITY else min(hard, ceiling)
        resource.setrlimit(kind, (value, value))
    narrow(resource.RLIMIT_AS, 2*1024**3)
    narrow(resource.RLIMIT_FSIZE, 128*MIB)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def publisher_limits():
    child_limits()
    hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    cap = min(hard, 512*MIB)
    resource.setrlimit(resource.RLIMIT_AS, (cap, cap))


def resource_sample(output):
    stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def free(path):
        s = os.statvfs(path); return s.f_bavail*s.f_frsize
    used = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
    try:
        output_free = free(output)
    except FileNotFoundError:
        output_free = None  # No filesystem assumption before the owned bootstrap creates it.
    return {'forecast': used+3200*MIB, 'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': free('/tmp'), 'source_free': free(HERE), 'output_free': output_free}


def guard(sample, baseline, admission=False, prebootstrap=False):
    if sample['forecast'] >= 15*1024**3 or sample['tmp_free'] < 512*MIB or sample['source_free'] < 128*MIB:
        raise RuntimeError('outer memory/storage reserve failed')
    if not prebootstrap and (sample['output_free'] is None or sample['output_free'] < (352 if admission else 160)*MIB):
        raise RuntimeError('outer exact output-filesystem reserve failed')
    if baseline is not None and any(sample[k] != baseline[k] for k in ('oom', 'oom_kill')):
        raise RuntimeError('outer OOM delta')


def observe_completion(phase, deadline, started, observations, exit_code):
    observed = time.monotonic()
    within = observed < deadline
    observations[phase] = {'deadline_s_from_start': deadline-started,
        'completion_observed_s_from_start': observed-started,
        'within_declared_phase': within, 'actual_child_exit': exit_code}
    if not within:
        raise TimeoutError(phase+' completion observed at or after declared deadline')


def supervise(argv, output, expected_plan, *, started=None, budgets=(280, 12, 6, 2), probe=resource_sample,
              publisher=PUBLISH, bootstrap=True, completion_observer=observe_completion):
    """Tests may pass short real-clock budgets and authored stdlib children only."""
    started = time.monotonic() if started is None else started
    work, cleanup_s, publication_s, tail_s = budgets
    work_end = started+work; cleanup_end = work_end+cleanup_s
    publication_end = cleanup_end+publication_s; whole_end = publication_end+tail_s
    children = []; log = bytearray(); samples = []; error = None; publication = None
    job = None; job_cleanup = None; publication_cleanup = None
    phase_observations = {}; publisher_exit = None
    interrupted = []
    env = {k: v for k, v in os.environ.items() if k not in ('PYTHONPATH', 'PYTHONHOME', 'PYTHONSTARTUP')}
    env.update(PYTHONDONTWRITEBYTECODE='1', OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1',
               MKL_NUM_THREADS='1', NUMEXPR_NUM_THREADS='1')
    def stop(signum, frame):
        interrupted.append(signum)
    previous = {s: signal.signal(s, stop) for s in (signal.SIGTERM, signal.SIGINT)}
    try:
        enable_subreaper()
        initial = probe(output); samples.append(initial); guard(initial, None, admission=True, prebootstrap=bootstrap)
        command = [PYTHON, '-B', '-c', BOOTSTRAP, str(output.parent), str(output), *argv] if bootstrap else argv
        job = subprocess.Popen(command, stdin=subprocess.PIPE if bootstrap else subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               start_new_session=True, preexec_fn=child_limits, env=env)
        children.append(job); os.set_blocking(job.stdout.fileno(), False)
        sampled = 0; admitted = not bootstrap
        while True:
            try:
                chunk = os.read(job.stdout.fileno(), 65536)
                log.extend(chunk)
                if len(log) > 8*MIB:
                    raise RuntimeError('outer captured stdout cap')
            except BlockingIOError:
                chunk = None
            if not admitted and b'"outer_bootstrap_ready": true' in log:
                current = probe(output); samples.append(current); guard(current, initial, admission=True)
                os.set_blocking(job.stdin.fileno(), False)
                if os.write(job.stdin.fileno(), b'GO\n') != 3:
                    raise RuntimeError('failed admission credit')
                job.stdin.close(); admitted = True
            code = job.poll()
            if code is not None and chunk == b'':
                completion_observer('work', work_end, started, phase_observations, code)
                break
            if interrupted or time.monotonic() >= work_end:
                raise TimeoutError('outer entire job deadline/interruption')
            if time.monotonic()-sampled >= .5:
                current = probe(output); samples.append(current); guard(current, initial, prebootstrap=not admitted)
                sampled = time.monotonic()
            time.sleep(.025)
        if code != 0:
            raise RuntimeError('inner actual command failed')
    except BaseException as failure:
        error = type(failure).__name__+': '+str(failure)
    finally:
        if children:
            job_cleanup = cleanup(children, cleanup_end)
            if job_cleanup['initial'] or job_cleanup['remaining']:
                error = error or 'owned job residue'
        try:
            if job_cleanup is not None and job_cleanup['remaining']:
                raise RuntimeError('cannot start publisher with unknown/live job ownership')
            final = probe(output); samples.append(final); guard(final, samples[0] if samples else None)
        except BaseException as failure:
            error = error or 'terminal outer resource guard: '+type(failure).__name__
        payload = {'schema': 'walkthu-magnetic-support-owned-watchdog-v4', 'publication_root': str(output),
            'expected_plan_sha256': expected_plan, 'job_passed': error is None,
            'job_exit': None if job is None else job.poll(), 'job_error': error,
            'job_cleanup': job_cleanup, 'resource_samples': samples, 'phase_observations_before_publication': dict(phase_observations),
            'log_b64': base64.b64encode(log).decode(), 'heavy_inner_admitted': locals().get('admitted', False),
            'budgets_s': {'work': work, 'cleanup': cleanup_s, 'publication': publication_s, 'tail': tail_s},
            'prepublication_wall_s_lower_bound': time.monotonic()-started}
        try:
            if job_cleanup is not None and job_cleanup['remaining']:
                raise RuntimeError('publication blocked by remaining owned job')
            if time.monotonic() >= publication_end:
                raise TimeoutError('no publication budget')
            publish_deadline = min(publication_end, time.monotonic()+publication_s)
            publish = subprocess.Popen([PYTHON, '-B', '-c', publisher], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                       stderr=subprocess.PIPE, start_new_session=True, preexec_fn=publisher_limits, env=env)
            children.append(publish)
            first = True
            while True:
                if time.monotonic() >= publish_deadline:
                    raise TimeoutError('owned receipt publication deadline')
                try:
                    stdout, stderr = publish.communicate(json.dumps(payload).encode() if first else None,
                        timeout=max(.001, min(.5, publish_deadline-time.monotonic())))
                    publisher_exit = publish.returncode
                    completion_observer('publication', publish_deadline, started, phase_observations, publisher_exit)
                    break
                except subprocess.TimeoutExpired:
                    first = False
                    observed = probe(output); samples.append(observed); guard(observed, samples[0])
            if publish.returncode != 0:
                raise RuntimeError('owned receipt publisher failed')
            publication = json.loads(stdout)
        except BaseException as failure:
            error = error or 'publication: '+type(failure).__name__
        publication_cleanup = cleanup(children, whole_end-.25)
        if publication_cleanup['initial'] or publication_cleanup['remaining']:
            error = error or 'publication owned residue'
        if interrupted:
            error = error or 'interrupted'
        try:
            observed = probe(output); guard(observed, samples[0] if samples else None)
        except BaseException as failure:
            error = error or 'postpublication resource guard: '+type(failure).__name__
        for child in children:
            for pipe in (child.stdin, child.stdout, child.stderr):
                if pipe is not None and not pipe.closed:
                    pipe.close()
        for sig, previous_handler in previous.items():
            signal.signal(sig, previous_handler)
    final_owned = owned_rows(children)
    passed = (error is None and publication is not None and publication.get('job_passed') is True and
              publication.get('inner_receipt_verified') is True and not final_owned and time.monotonic() < whole_end and
              all(phase_observations.get(phase, {}).get('within_declared_phase') is True for phase in ('work', 'publication')))
    return {'status': 'passed' if passed else 'failed', 'publication': publication, 'error': error,
            'actual_inner_exit': None if job is None else job.poll(), 'job_cleanup': job_cleanup,
            'publisher_exit': publisher_exit, 'phase_observations': phase_observations,
            'publication_cleanup': publication_cleanup, 'final_owned': final_owned,
            'postpublication_wall_s_lower_bound': time.monotonic()-started,
            'whole_cap_s': sum(budgets), 'receipt_terminal_and_actual_exit_all_required': True}


def main():
    started = time.monotonic()
    inherited_hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    hard = 2*1024**3 if inherited_hard == resource.RLIM_INFINITY else min(inherited_hard, 2*1024**3)
    resource.setrlimit(resource.RLIMIT_AS, (min(512*MIB, hard), hard))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    args = parser.parse_args()
    if not args.execute:
        parser.error('runtime remains held without explicit parent release')
    output = OUTPUT/('supervision-'+str(uuid.uuid4()))
    argv = [PYTHON, '-B', str(HERE/'inner.py'), '--execute', '--expected-plan-sha256', args.expected_plan_sha256,
            '--supervision-started', str(started)]
    result = supervise(argv, output, args.expected_plan_sha256, started=started)
    # Small nonblocking terminal: a missing/failed write never becomes success.
    os.set_blocking(sys.stdout.fileno(), False)
    try:
        body = (json.dumps(result, sort_keys=True)+'\n').encode()
        if len(body) > 4096 or os.write(sys.stdout.fileno(), body) != len(body):
            return 1
    except (BlockingIOError, BrokenPipeError):
        return 1
    return 0 if result['status'] == 'passed' and time.monotonic()-started < 300 else 1


if __name__ == '__main__':
    raise SystemExit(main())
