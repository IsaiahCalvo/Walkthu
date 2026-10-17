#!/usr/bin/env python3
"""MIT. Rebind actual signed APK proof to RAM source, never launch/mount/copy.

The reviewed existing binder checks the immutable APK and actual build terminal.
This changes only the NEW runtime source/configuration/forecast and derives one
caller with exact new plan/draft pins. No successful Android proof is emitted.
"""
import argparse
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys
from prepare_ram import amend,amend_admission,amend_quarantine,one,COPY_BYTES,GROWTH_BYTES,WORKSPACE_MINIMUM

HERE=Path(__file__).resolve().parent
PARENT=HERE.parent/'guest'
PARENT_BIND_SHA='ac3932524ee4d87cbfa852f1dfbb6f52398a280a389e6b26d1762f51e89d8d48'
CALLER_SHA='ada86156d9db19c5a4b18da1545c8a15c23a9d7a481e8ab042232d88a30f2730'


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def initial_forecast():
    return {'private_copy_bytes':COPY_BYTES,'new_guest_writes_bytes':GROWTH_BYTES,'qemu_estimate_bytes':3758096384,
        'other_work_estimate_bytes':134217728,'sampled_shared_stop_bytes':15*1024**3,
        'workspace_full_forensic_copy_logs_floor_bytes':WORKSPACE_MINIMUM}


def derive_caller(caller,plan_sha,draft_sha):
    caller=one(caller,"PLAN_SHA='ce9cc95befa462165d148c67b301637627920cb2a21c6afcae8884f1019a45f8'","PLAN_SHA='"+plan_sha+"'")
    caller=one(caller,"DRAFT_SHA='49d744373039054c123f1a44a302705fd3818df0dc25b9f205079591e4e70d30'","DRAFT_SHA='"+draft_sha+"'")
    caller=one(caller,"+4563402752+268435456+134217728<15*1024**3","+660180992+3758096384+268435456+134217728<15*1024**3")
    return one(caller,"free('/workspace')>=1067028480","free('/workspace')>=1129943040")


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for name in ('historical-draft','apk','build-receipt','inspection','publication-directory','output'):q.add_argument('--'+name,required=True)
    args=q.parse_args()
    if sha(PARENT/'bind_guest.py')!=PARENT_BIND_SHA or sha(PARENT/'run_guest.py')!=CALLER_SHA:raise ValueError('exact-frozen-original-binder-caller-required')
    sys.path.insert(0,str(PARENT))
    spec=importlib.util.spec_from_file_location('frozen_actual_APK_binder',PARENT/'bind_guest.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    old=sys.argv;sys.argv=['bind']+sum(([flag,getattr(args,flag[2:].replace('-','_'))]for flag in ('--historical-draft','--apk','--build-receipt','--inspection','--publication-directory','--output')),[])
    try:
        with contextlib.redirect_stdout(io.StringIO()):module.main()
    finally:sys.argv=old
    out=Path(args.output);source=out/'runtime-source';draft=json.loads((out/'draft.json').read_bytes());plan=draft['admission_plan']
    original_draft_sha=sha(out/'draft.json')
    (source/'run.py').write_text(amend((source/'run.py').read_text()))
    (source/'verify_plan.py').write_text(amend_admission((source/'verify_plan.py').read_text()))
    (source/'quarantine_avd.py').write_text(amend_quarantine((source/'quarantine_avd.py').read_text()))
    shutil.copyfile(HERE/'ram_watch.py',source/'ram_watch.py')
    sources={p.name:sha(p)for p in source.iterdir()if p.suffix=='.py'and p.name!='cleanup_dual.py'or p.name in ('smoke-binding.json','dual-binding.json')}
    if len(sources)!=17:raise ValueError('exact17-RAM-runtime-closure')
    plan['source_files_sha256']=sources;plan['parent_free_minimum_bytes']=WORKSPACE_MINIMUM
    plan['resource_forecast']=initial_forecast()
    if '--retain-stopped-avd'in plan['run_arguments']:raise ValueError('no-duplicate-runtime-retention-argument')
    plan['run_arguments']+=['--retain-stopped-avd','--quarantine-failure-hold-seconds','1']
    overlay={'schema':'walkthu-NEW-RAM-warm-runtime-overlay/v1','release':False,'source_files_sha256':sources,'configured_guest_RAM_MiB':1792,'unchanged_QEMU_overhead_MiB':1792,
        'logical_tmpfs_bytes':6*1024**3,'physical_RAM_reserved_or_hardquota':False,'sampled_AVD_growth_limit_bytes':GROWTH_BYTES,
        'namespace_held_until_NEW_forensic_copy':True,'forensic_phase_s':30,'workspace_FULL_resulting_copy_logs_floor_bytes':WORKSPACE_MINIMUM,
        'factory_sha256':sha(HERE/'prepare_ram.py'),'sampler_sha256':sha(HERE/'ram_watch.py'),'original_dual_draft_sha256':original_draft_sha,'SDK_or_AVD_body_read_or_native_guest_executed':False}
    (source/'RAM-overlay.json').write_text(json.dumps(overlay,sort_keys=True,indent=2)+'\n')
    (out/'plan.json').write_text(json.dumps(plan,sort_keys=True,indent=2)+'\n');plan_sha=sha(out/'plan.json')
    draft.update(schema='walkthu-NEW-RAM-warm-guest-draft/v1',admission_plan=plan,admission_plan_sha256=plan_sha,
        source_overlay_sha256=sha(source/'RAM-overlay.json'),source_configuration='real6GiBtmpfs/warm660MBcopy/configuredRAM1792/unchanged1792overhead',
        namespace_lease_forensic_phase_s=30,phase_sum_s=3985,old_workspace_cleanup_not_applicable_to_RAM_mount=True,cleanup_source_sha256=None)
    (out/'draft.json').write_text(json.dumps(draft,sort_keys=True,indent=2)+'\n');draft_sha=sha(out/'draft.json')
    caller=derive_caller((PARENT/'run_guest.py').read_text(),plan_sha,draft_sha)
    call_dir=out/'caller-source';call_dir.mkdir(mode=0o700);(call_dir/'run_guest.py').write_text(caller);shutil.copyfile(PARENT/'level1_audit.py',call_dir/'level1_audit.py')
    binding={'schema':'walkthu-NEW-warm-RAM-native-binding/v1','release':False,'execution_ready':False,'plan_path':str(out/'plan.json'),'plan_sha256':plan_sha,
        'draft_sha256':draft_sha,'runtime_source_files_sha256':sources,'caller_sources_sha256':{p.name:sha(p)for p in call_dir.iterdir()},
        'parent_caller_sha256':CALLER_SHA,'parent_binder_sha256':PARENT_BIND_SHA,'initial_private_copy_charged':True,'postcopy_private_copy_already_in_baseline':True,
        'initial_QEMU_forecast_bytes':plan['resource_forecast']['qemu_estimate_bytes'],'full_forensic_workspace_minimum_bytes':WORKSPACE_MINIMUM,'actual_SDK434_hashes_mount_copy_Android_or_proof':False}
    (out/'RAM-binding.json').write_text(json.dumps(binding,sort_keys=True,indent=2)+'\n')
    print(json.dumps({'status':'bound-actual-signed-APK-to-unreleased-NEW-RAM-source','plan_path':str(out/'plan.json'),'plan_sha256':plan_sha,'draft_sha256':draft_sha,'RAM_binding_sha256':sha(out/'RAM-binding.json'),'caller_path':str(call_dir/'run_guest.py')}))


if __name__=='__main__':main()
