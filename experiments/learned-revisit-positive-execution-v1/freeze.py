# SPDX-License-Identifier: MIT
"""SOURCE/SMALL CONTROL METADATA ONLY; never reads cached decisions/reference/tool bodies."""
import ast
import hashlib
import json
from pathlib import Path
import uuid

H=Path(__file__).resolve().parent
WORKER=Path('/workspace/scratch/indoor-basalt-generic-native-worker/experiments/learned-revisit-positive-qualification-v1')
ROOT=Path('/workspace/scratch/indoor-runtime')
PLAN_SHA='11fe6b5710d841a58307eedaeac9661623bcdc42dca06353c99b7bf159a8a02e'
OWNER_SHA='32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'
CONTROL=Path('/workspace/scratch/learned-revisit-positive-qualification-v1-external/controls-fa8be6ea-70e0-4c35-bc3d-51495959a078')
M=1024**2

def small(path, expected=None):
    p=Path(path)
    if p.is_symlink()or p.stat().st_size>128*1024:raise ValueError('source-or-small-metadata-only')
    raw=p.read_bytes();sha=hashlib.sha256(raw).hexdigest()
    if expected is not None and sha!=expected:raise ValueError('expected-small-source-or-control-hash')
    return dict(path=str(p),realpath=str(p.resolve()),bytes=len(raw),sha256=sha),raw

def main():
    output=H/'execution-plan-v4.json'
    if output.exists():raise ValueError('separate-version-required-no-frozen-plan-overwrite')
    worker_plan,raw=small(WORKER/'plan.json',PLAN_SHA);p=json.loads(raw)
    source={}
    def add(path, expected=None):
        pin,raw=small(path,expected);source[pin['path']]=pin;return pin,raw
    for f in H.iterdir():
        if f.suffix=='.py'or f.name in ('README.md','LICENSE'):add(f)
    for name,digest in p['sources'].items():add(WORKER/name,digest)
    for row in p['reviewed_existing_sources']:
        pin,_=add(row['path'],row['sha256'])
        if pin['bytes']!=row['bytes']:raise ValueError('existing-source-size')
    source[worker_plan['path']]=worker_plan
    owner,_=add(ROOT/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py',OWNER_SHA)
    controls,control_raw=add(CONTROL/'receipt.json','6f3dbb0b6693da70b470ab4ff0ae6556fc0dcd17a36f55d14116a2cf29bbb920')
    tool,tool_raw=add(CONTROL/'actual-tool-observation.json','69890e381bf06d93a749f779cee8d44ee980f47438df4dd58d17ce211d7e65e3')
    if json.loads(control_raw)['tests_run']!=22 or json.loads(tool_raw)['actual_tool_exit']!=0:raise ValueError('known22-control-proof')
    paths={f.name:str(f)for f in H.iterdir()if f.is_file()}
    tests=ast.parse((H/'test_contract.py').read_text())
    count=sum(isinstance(n,ast.FunctionDef)and n.name.startswith('test_')for n in ast.walk(tests))
    if count!=16:raise ValueError('exact16-authored-methods')
    parent=Path(p['output_parent']);nonce=str(uuid.uuid4())
    actual_owner=str(parent/('positive-supervision-'+nonce)/'owner')
    controls_owner=str(parent/('positive-controls-supervision-'+str(uuid.uuid4()))/'owner')
    interpreter=dict(p['interpreter']);interpreter['realpath']=str(Path(interpreter['path']).resolve())
    plan=dict(schema='learned-revisit-positive-owned-execution-plan/v1',released=False,
        status='SOURCE-ONLY-NO-DATA-OR-WRAPPER-CONTROLS-EXECUTED',worker_plan=worker_plan,
        worker=source[str(WORKER/'worker.py')],controls_receipt=controls,controls_tool=tool,
        owner=owner,interpreter=interpreter,source_pins=list(source.values()),
        entry_sha256=source[str(H/'run.py')]['sha256'],publisher_sha256=source[str(H/'publish.py')]['sha256'],
        owner_output=actual_owner,worker_output=str(parent/('actual-'+nonce)),authored_controls=count,
        stages={'actual':dict(owner_output=actual_owner,budgets_s=[160,10,6,4],AS_bytes=2*1024**3,forecast_bytes=3200*M),
                'controls':dict(owner_output=controls_owner,budgets_s=[35,10,10,5],AS_bytes=512*M,forecast_bytes=512*M)},
        unchanged_input_pins=p['inputs'],unchanged_provided_reference=p['provided_reference'],
        cohort=p['cohort'],shared_limit_bytes=15*1024**3,tmp_floor_bytes=512*M,source_floor_bytes=128*M,
        output_admission_bytes=136*M,combined_output_cap_bytes=8*M,per_file_cap_bytes=M,watch_s=.5,
        reference_and_cached_bodies_opened_during_preparation=False,interpreter_body_freshly_hashed_during_preparation=False,
        compiled_worker_cache_bypass=True,actual_tool_exit_terminal_receipt_owned_clear_all_required=True)
    with output.open('x')as f:json.dump(plan,f,sort_keys=True,indent=2);f.write('\n')
    print(json.dumps(dict(plan=str(output),sha256=hashlib.sha256(output.read_bytes()).hexdigest(),source_pins=len(source),authored_controls=count)))
if __name__=='__main__':main()
