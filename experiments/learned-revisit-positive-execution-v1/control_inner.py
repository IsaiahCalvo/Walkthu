# SPDX-License-Identifier: MIT
"""Pure wrapper controls only; no imports or execution of the actual GT worker."""
import time
START = time.monotonic()
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import sys
import tempfile
import types
import unittest

H = Path(__file__).resolve().parent

def main():
    q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
    raw=Path(a.plan).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=a.sha256:raise ValueError('authored-plan-drift')
    plan=json.loads(raw)
    def verify():
        bodies={}
        for pin in plan['source_pins']:
            f=Path(pin['path']); body=f.read_bytes()
            if len(body)!=pin['bytes']or hashlib.sha256(body).hexdigest()!=pin['sha256']or f.is_symlink()or str(f.resolve())!=pin['realpath']:raise ValueError('authored-source-drift')
            bodies[str(f)]=body
        return bodies
    bodies=verify();root=Path(plan['stages']['controls']['owner_output'])
    temporary=root/'tmp';temporary.mkdir();tempfile.tempdir=str(temporary);os.environ['TMPDIR']=str(temporary)
    module=types.ModuleType('contract');module.__file__=str(H/'contract.py');sys.modules['contract']=module
    exec(compile(bodies[module.__file__],module.__file__,'exec'),module.__dict__)
    tests=types.ModuleType('positive_execution_authored_tests');tests.__file__=str(H/'test_contract.py');sys.modules[tests.__name__]=tests
    exec(compile(bodies[tests.__file__],tests.__file__,'exec'),tests.__dict__)
    suite=unittest.defaultTestLoader.loadTestsFromModule(tests)
    if suite.countTestCases()!=plan['authored_controls']:raise ValueError('exact-authored-control-count')
    output=io.StringIO();result=unittest.TextTestRunner(stream=output,verbosity=2).run(suite)
    with (root/'authored-controls.txt').open('x')as f:f.write(output.getvalue());f.flush();os.fsync(f.fileno())
    verify()
    if any(temporary.iterdir()):raise ValueError('authored-temporary-not-clean')
    passed=result.wasSuccessful()and result.testsRun==plan['authored_controls']and not result.skipped and time.monotonic()-START<35
    state=dict(schema='learned-revisit-positive-execution-authored/v1',status='passed'if passed else'failed',child_exit=0 if passed else 1,source_unchanged=True,execution_plan_sha256=a.sha256,authored_controls=result.testsRun,failures=len(result.failures),errors=len(result.errors),skipped=len(result.skipped),cached_data_or_reference_read=False,actual_worker_executed=False)
    body=(json.dumps(state,sort_keys=True,indent=2)+'\n').encode();p=root/'inner-receipt.json'
    with p.open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
    print(json.dumps(dict(receipt=str(p),sha256=hashlib.sha256(body).hexdigest())),flush=True)
    return 0 if passed and time.monotonic()-START<35 else 1
if __name__=='__main__':raise SystemExit(main())
