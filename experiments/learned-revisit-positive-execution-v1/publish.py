# SPDX-License-Identifier: MIT
"""Executed from one authenticated source buffer by the v4 publication child."""
import base64
import hashlib
import json
import os
from pathlib import Path

value = json.load(__import__('sys').stdin)
root = Path(value.pop('publication_root')); log = base64.b64decode(value.pop('log_b64'))
plan_raw = Path(EXECUTION_PLAN).read_bytes()
if hashlib.sha256(plan_raw).hexdigest() != EXECUTION_SHA: raise ValueError('publisher-plan-drift')
plan = json.loads(plan_raw)
def sources():
    for pin in plan['source_pins']:
        f = Path(pin['path']); raw = f.read_bytes()
        if f.is_symlink() or str(f.resolve()) != pin['realpath'] or len(raw) != pin['bytes'] or hashlib.sha256(raw).hexdigest() != pin['sha256']:
            raise ValueError('publisher-source-postguard')
    if Path(EXECUTION_PLAN).read_bytes() != plan_raw: raise ValueError('publisher-plan-postguard')
def tool():
    pin = plan['interpreter']; f = Path(pin['path']); d = hashlib.sha256(); size = 0
    if str(f.resolve()) != pin['realpath']: raise ValueError('interpreter-path-drift')
    with f.open('rb') as stream:
        for block in iter(lambda: stream.read(1024**2), b''): d.update(block); size += len(block)
    if size != pin['bytes'] or d.hexdigest() != pin['sha256']: raise ValueError('interpreter-body-drift')
sources(); tool()
with (root/'inner.log').open('xb') as f: f.write(log); f.flush(); os.fsync(f.fileno())
value['inner_log_sha256'] = hashlib.sha256(log).hexdigest(); value['inner_receipt_verified'] = False
if value['job_passed']:
    try:
        terminal = json.loads(log.decode().strip().splitlines()[-1]); p = Path(terminal['receipt'])
        if p != root/'inner-receipt.json': raise ValueError('exact-inner-adapter-receipt')
        raw = p.read_bytes(); inner = json.loads(raw)
        if (hashlib.sha256(raw).hexdigest() != terminal['sha256'] or inner['status'] != 'passed' or
                inner['child_exit'] != 0 or inner['source_unchanged'] is not True or
                inner['execution_plan_sha256'] != EXECUTION_SHA): raise ValueError('inner-adapter-failed')
        if EXECUTION_STAGE == 'actual':
            if inner['worker_return_exit'] != 0 or inner['queries'] != 1374 or inner['training'] != 171:
                raise ValueError('worker-completion-required')
            for name, pin in inner['worker_outputs'].items():
                f = Path(plan['worker_output'])/name; body = f.read_bytes()
                if f.is_symlink() or len(body) != pin['bytes'] or hashlib.sha256(body).hexdigest() != pin['sha256']:
                    raise ValueError('worker-output-publication-drift')
        elif inner['authored_controls'] != plan['authored_controls']:
            raise ValueError('all-authored-controls-required')
        value.update(inner_receipt_verified=True, inner_receipt=str(p), inner_receipt_sha256=terminal['sha256'])
    except BaseException as e:
        value.update(job_passed=False, inner_receipt_error=type(e).__name__)
value['status'] = 'evidence-published-final-owner-tail-pending'
value['execution_stage'] = EXECUTION_STAGE
with (root/'receipt.json').open('x') as f: json.dump(value, f, sort_keys=True, indent=2); f.write('\n'); f.flush(); os.fsync(f.fileno())
sources(); tool()
body = (root/'receipt.json').read_bytes()
print(json.dumps({'receipt': str(root/'receipt.json'), 'sha256': hashlib.sha256(body).hexdigest(),
    'job_passed': value['job_passed'], 'inner_receipt_verified': value['inner_receipt_verified']}), flush=True)
