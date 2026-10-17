# SPDX-License-Identifier: MIT
"""Owned verification/actual immutable worker/publication adapter. Source-only until lease."""
import time
START = time.monotonic()
import argparse
import contextlib
import hashlib
import importlib.abc
import importlib.util
import io
import json
import os
from pathlib import Path
import resource
import signal
import sys
from contract import captured, controls_admitted, inventory, observed_completion, worker_admitted, verify_dependencies, DEPENDENCY_KEYS

H = Path(__file__).resolve().parent
M = 1024**2


class CachedSources(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def __init__(self, bodies): self.bodies = bodies
    def find_spec(self, fullname, path=None, target=None):
        return importlib.util.spec_from_loader(fullname, self) if fullname in self.bodies else None
    def create_module(self, spec): return None
    def exec_module(self, module):
        path, raw = self.bodies[module.__name__]
        module.__file__ = path
        exec(compile(raw, path, 'exec'), module.__dict__)


class BoundedText(io.StringIO):
    def write(self, value):
        if self.tell()+len(value) > 4096: raise ValueError('bounded-safe-worker-terminal')
        return super().write(value)


def main():
    q = argparse.ArgumentParser(); q.add_argument('--plan', required=True); q.add_argument('--sha256', required=True)
    a = q.parse_args()
    resource.setrlimit(resource.RLIMIT_AS, (2*1024**3, 2*1024**3))
    resource.setrlimit(resource.RLIMIT_FSIZE, (M, M)); resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    plan_raw = Path(a.plan).read_bytes()
    if hashlib.sha256(plan_raw).hexdigest() != a.sha256: raise ValueError('execution-plan-drift')
    plan = json.loads(plan_raw)
    receipt_path = Path(plan['owner_output'])/'inner-receipt.json'
    state = {'schema': 'learned-revisit-positive-execution-inner/v1', 'status': 'failed',
        'child_exit': 1, 'source_unchanged': False, 'worker_return_exit': None,
        'worker_execution_started': False, 'reference_open_intent_observed': None,
        'reference_body_read_completed': None, 'classifier_or_guard_execution': False,
        'execution_plan_sha256': a.sha256, 'worker_plan_sha256': plan['worker_plan']['sha256'],
        'actual_pid': os.getpid(), 'worker_time_cap_s': 160}
    worker_raw = None; start = None; transcript = BoundedText(); finder = None
    def verify():
        if Path(a.plan).read_bytes() != plan_raw: raise ValueError('execution-plan-postguard')
        return {row['path']: captured(row) for row in plan['source_pins']}
    def tool():
        pin = plan['interpreter']; p = Path(pin['path']); d = hashlib.sha256(); size = 0
        if str(p.resolve()) != pin['realpath']: raise ValueError('interpreter-path-drift')
        with p.open('rb') as f:
            for block in iter(lambda: f.read(M), b''): d.update(block); size += len(block)
        if size != pin['bytes'] or d.hexdigest() != pin['sha256']: raise ValueError('interpreter-body-drift')
    def publish():
        body = (json.dumps(state, sort_keys=True, allow_nan=False, indent=2)+'\n').encode()
        with receipt_path.open('xb') as f: f.write(body); f.flush(); os.fsync(f.fileno())
        return hashlib.sha256(body).hexdigest()
    try:
        state['stage'] = 'source-admission'
        bodies = verify(); tool()
        state['stage'] = 'controls-admission'
        controls_admitted(json.loads(captured(plan['controls_receipt'])), json.loads(captured(plan['controls_tool'])),
            plan['controls_receipt']['sha256'], plan['worker_plan']['sha256'])
        state['stage'] = 'worker-plan-admission'
        wp = json.loads(captured(plan['worker_plan']))
        if wp['cohort']['queries'] != 1374 or wp['cohort']['training'] != 171 or wp['released'] is not False:
            raise ValueError('unchanged1374-171-unreleased-worker-plan')
        # The saved metadata dependencies are byte-hashed without semantic
        # parsing; reference access remains solely in the unchanged worker.
        state['stage'] = 'metadata-dependency-preflight'
        state['metadata_dependency_preflight'] = verify_dependencies(wp['inputs'])
        output = Path(plan['worker_output'])
        if output.exists() or output.parent != Path(wp['output_parent']) or any(p.is_symlink() for p in output.parents):
            raise ValueError('fresh-exact-immutable-worker-output')
        worker_path = plan['worker']['path']; worker_raw = bodies[worker_path]
        names = ['coverage', 'positive_proxy', 'ordered_curve', 'source_loader']
        cached = {name: (str(Path(worker_path).parent/(name+'.py')),
                         bodies[str(Path(worker_path).parent/(name+'.py'))]) for name in names}
        if any(name in sys.modules for name in names): raise ValueError('no-preloaded-project-modules')
        finder = CachedSources(cached); sys.meta_path.insert(0, finder)
        argv = [worker_path, '--execute', '--plan-sha256', plan['worker_plan']['sha256'], '--output', plan['worker_output']]
        sys.argv = argv
        state.update(worker_execution_started=True, worker_argv=argv, executed_worker_sha256=hashlib.sha256(worker_raw).hexdigest())
        state['stage'] = 'worker-execution'
        start = time.monotonic()
        try:
            with contextlib.redirect_stdout(transcript):
                exec(compile(worker_raw, worker_path, 'exec'), {'__name__': '__main__', '__file__': worker_path})
        except SystemExit as e:
            state['worker_return_exit'] = e.code if type(e.code) is int else (0 if e.code is None else 1)
        state['stage'] = 'worker-return-observed'
        now = time.monotonic(); state['worker_observed_wall_s'] = now-start
        observed_completion(start, now, 160)
        state['stage'] = 'worker-output-admission'
        worker_receipt_pin = plan['worker_output']+'/receipt.json'
        raw = Path(worker_receipt_pin).read_bytes()
        actual = json.loads(raw)
        files = worker_admitted(actual, plan['worker_plan']['sha256'], output, state['worker_return_exit'], now-start)
        terminal = json.loads(transcript.getvalue().strip())
        if terminal.get('status') != 'passed' or terminal.get('queries') != 1374 or terminal.get('physical_positive_recall') is not None or terminal.get('population_false_positive_rate') is not None or terminal.get('useful_detector_qualified') is not False:
            raise ValueError('actual-safe-worker-terminal-required')
        state['stage'] = 'final-source-and-tool-postguards'
        verify(); tool(); captured(plan['controls_receipt']); captured(plan['controls_tool'])
        state.update(status='passed', child_exit=0, source_unchanged=True,
            worker_receipt={'path': worker_receipt_pin, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()},
            worker_outputs=files, worker_terminal=terminal, queries=1374, training=171,
            reference_open_intent_observed=True, reference_body_read_completed=True)
    except BaseException as e:
        state.update(status='failed', child_exit=1, error_class=type(e).__name__)
        if getattr(e, 'dependency_key', None) in DEPENDENCY_KEYS:
            state['failed_dependency'] = e.dependency_key
            state['dependency_failure_class'] = e.dependency_failure_class
        if start is not None: state['worker_observed_wall_s'] = time.monotonic()-start
        # Existence is only an observed read intent, never completion proof.
        state['reference_open_intent_observed'] = (Path(plan['worker_output'])/'reference-open-intent.json').exists()
        try: verify(); state['source_unchanged'] = True
        except BaseException: state['source_unchanged'] = False
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        if finder is not None: sys.meta_path.remove(finder)
    state['whole_inner_observed_s_before_publication'] = time.monotonic()-START
    if state['whole_inner_observed_s_before_publication'] >= 160:
        state.update(status='failed', child_exit=1, error_class='WholeInnerWorkObservedLate')
    digest = publish()
    # Existing v4 publisher joins this explicit adapter receipt, never the
    # incompatible worker receipt alone. Final outer exit/cleanup still needed.
    print(json.dumps({'receipt': str(receipt_path), 'sha256': digest}), flush=True)
    return 0 if state['status'] == 'passed' and time.monotonic()-START < 160 else 1


if __name__ == '__main__': raise SystemExit(main())
