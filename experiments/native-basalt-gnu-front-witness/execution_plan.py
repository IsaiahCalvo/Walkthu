# SPDX-License-Identifier: MIT
"""Freeze owner/worker commands after a source plan; no subprocess or estimator."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/workspace/scratch/native-basalt-jni-external')
ROOT=Path('/workspace/scratch/indoor-runtime')


def record(path):
    p=Path(path).absolute();h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024**2),b''):h.update(b)
    return {'path':str(p),'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}


def main(source,output):
    if output.exists():raise ValueError('new immutable execution plan only')
    source=source.absolute()
    p=json.loads(source.read_bytes())
    def meta(path):return record(path)
    own={str(f):{k:v for k,v in record(f).items() if k!='path'} for f in HERE.iterdir() if f.suffix in ['.py','.cpp']}
    helper=ROOT/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py'
    interpreter=[sys.executable,'/workspace/scratch/rgbd-odometry-venv/bin/python','/usr/bin/python3']
    for f in [helper,source,*map(Path,interpreter)]:own[str(f)]={k:v for k,v in record(f).items() if k!='path'}
    v={'schema':'walkthu-GNU-v2-owned-execution-plan/v1','status':'source-frozen-unexecuted','cpu':3,
       'entry_source':own,'owner_sha256':record(helper)['sha256'],'source_plan':record(source),
       'current_preparation':record(HERE/'current-input-preparation.json'),
       'original_full_plan':meta(ROOT/'experiments/native-basalt-jni/full-build/plan.json'),
       'original_dependency':meta(EXTERNAL/'gnu-dependency-completion-v1/receipt.json'),
       'original_index':meta(EXTERNAL/'gnu-full-host-v1/host/compile_commands.json'),
       'actual_ninja':meta(EXTERNAL/'gnu-full-host-v1/host/build.ninja'),
       'stages':{
          'controls':{'root':'/workspace/scratch/native-basalt-gnu-front-witness-external/controls-v1',
              'budgets_s':[50,6,3,1],'AS_bytes':512*1024**2,'forecast_bytes':896*1024**2,
              'output_cap_bytes':8*1024**2,'expected_tests':24,'raw_or_compiler_execution':False},
          'build':{'root':'/workspace/scratch/native-basalt-gnu-front-witness-external/actual-v1',
              'budgets_s':[840,30,20,10],'AS_bytes':2*1024**3,'forecast_bytes':2560*1024**2,
              'output_cap_bytes':256*1024**2,'math_compilation':False,'fresh_TUs':3,
              'estimator_or_Android_execution':False}},
       'source_plan_future_output_matches_build_root':p['future_commands']['link_argv'][-2].startswith('/workspace/scratch/native-basalt-gnu-front-witness-external/actual-v1/'),
       'joint_future_growth_cli_required':True,'root_runtime_lease':None,
       'actual_receipt_terminal_and_tool_exit_required':True,
       'qualified_owner_local_parameterization':{'CPU':3,'child_AS':'stage-specific512MiB/2GiB','child_FSIZE_bytes':128*1024**2,
          'root_soft_AS_bytes':512*1024**2,'root_hard_AS_bytes':2*1024**3,
          'publication_child_AS_bytes':512*1024**2,'owner_shared_source_mutated':False,
          'bootstrap_delta':'same ancestor-symlink guard;mkdir(parents=True) inside bounded bootstrap child for fresh external namespace',
          'continuous_guard':'0.5s best-effort anon+shmem+kernel +declared own/joint growth;OOM deltas0;tmp512/workspace128;not an OS reservation',
          'effective_controls_output_admission_bytes':352*1024**2,'effective_build_output_admission_bytes':416*1024**2},
       'current_tool_snapshot_is_NOT_artifact_admission':True,
       'pending':['root release for24 controls','actual successful controls receipt/terminal/tool0',
          'root resource release for fresh GNU3TU build','postlink static GNU ELF inspection and actual runtime admission',
          'separate saved601 qualification adapter/plan before runtime outputs'],
    }
    if not v['source_plan_future_output_matches_build_root']:raise ValueError('exact planned build output mismatch')
    output.write_text(json.dumps(v,indent=2)+'\n')
    print(json.dumps({'execution_plan_sha256':record(output)['sha256'],'status':v['status'],'controls':24,
        'tests_compiler_runtime_executed':False}))


if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--source-plan',type=Path,required=True);a.add_argument('--output',type=Path,required=True)
    args=a.parse_args();main(args.source_plan,args.output)
