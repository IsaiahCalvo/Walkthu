# SPDX-License-Identifier: MIT
"""Actual TAP count, private logs and source/tool guards; no camera/reference/backend."""
import hashlib, json, os, re, resource, subprocess, time
from pathlib import Path
from run import pinned, verify

def execute(p):
    start = time.monotonic(); out = Path(p['output']); child = None
    r = {'schema': 'walkthu-ordinal-monocular-controls-worker/v1', 'status': 'pending', 'child_exit': 1,
         'source_unchanged': False, 'authored_tests': 0, 'actual_test_exit': None, 'Basalt_backend_executed': False,
         'numerical_initializer_execution_attempted': False, 'numerical_initializer_controls_completed': False,
         'camera_or_dataset_read': False, 'actual_child': None, 'remaining_direct_child': None}
    def save():
        path = out/'worker.json'; path.write_text(json.dumps(r, sort_keys=True, indent=2)+'\n')
        with path.open('rb') as f: os.fsync(f.fileno())
    def identity(pid):
        try:
            b = Path(f'/proc/{pid}/stat').read_text(); f = b[b.rfind(')')+2:].split()
            return {'pid': pid, 'start': f[19], 'group': int(f[2]), 'state': f[0]}
        except (FileNotFoundError, ProcessLookupError): return None
    try:
        save(); verify(p); r['source_pre_held'] = True; save()
        # No inherited Node flags/loaders/package path; imports are relative and own-pinned.
        tmp = out/'tmp'; cache = out/'node-cache'; tmp.mkdir(); cache.mkdir()
        env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'TZ': 'UTC', 'TMPDIR': str(tmp),
               'NODE_COMPILE_CACHE': str(cache), 'NODE_DISABLE_COLORS': '1'}
        def limits(): resource.setrlimit(resource.RLIMIT_CPU, (50, 50))
        at = time.monotonic()
        with (out/'controls.tap').open('xb') as log:
            child = subprocess.Popen(p['command'], cwd=p['cwd'], env=env, stdout=log, stderr=subprocess.STDOUT, preexec_fn=limits)
            r['actual_child'] = identity(child.pid); r['numerical_initializer_execution_attempted'] = True; save()
            code = child.wait(timeout=max(.001, 47-(time.monotonic()-start)))
        r['actual_test_exit'] = code; r['actual_test_wall_s'] = time.monotonic()-at; save()
        if code != 0: raise ValueError('actual-37-controls-nonzero-see-private-TAP')
        text = (out/'controls.tap').read_text()
        for name, want in [('tests',37),('pass',37),('fail',0),('cancelled',0),('skipped',0),('todo',0)]:
            if re.findall(r'^# '+name+r' (\d+)$', text, re.M) != [str(want)]: raise ValueError('actual-exact37-unskipped-TAP-required')
        if len(re.findall(r'^ok \d+ - ', text, re.M)) != 37: raise ValueError('actual37-top-level-methods-required')
        r['authored_tests'] = 37; r['numerical_initializer_controls_completed'] = True; r['TAP_sha256'] = hashlib.sha256(text.encode()).hexdigest()
        verify(p); r.update(status='passed', child_exit=0, source_unchanged=True)
    except BaseException as e:
        r.update(status='failed', error_type=type(e).__name__, error=str(e)[:512], child_exit=1)
    finally:
        if child is not None and child.poll() is None:
            try: child.kill(); child.wait(timeout=.5)
            except BaseException: r.update(status='failed', child_exit=1, cleanup_unknown=True)
        r['remaining_direct_child'] = None if child is None else identity(child.pid)
        if r['remaining_direct_child'] is not None: r.update(status='failed', child_exit=1)
        try: verify(p); r['source_post_held'] = True
        except BaseException as e: r.update(status='failed', child_exit=1, source_unchanged=False, postguard_error=type(e).__name__)
        r['observed_worker_wall_s'] = time.monotonic()-start
        if r['observed_worker_wall_s'] >= 50: r.update(status='failed', child_exit=1)
        save()
    body = (out/'worker.json').read_bytes()
    print(json.dumps({'receipt': str(out/'worker.json'), 'sha256': hashlib.sha256(body).hexdigest()}), flush=True)
    return r['child_exit'] if time.monotonic()-start < 50 else 1
