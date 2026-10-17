#!/usr/bin/env python3
"""MIT. NEW warm-copy RAM AVD source; original source/SDK/quarantine unchanged.

No SDK or original image body is read. No mount/copy/emulator occurs. This variant
uses a real6GiB tmpfs, configured1792MiB guestRAM and unchanged1792MiB overhead.
Initial forecast charges660180992B copy+256MiB bounded growth+3.5GiB QEMU+128MiB.
Full resulting copy+64MiB logs+128MiB floor is reserved on workspace for forensics.
"""
import argparse
import ast
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys

HERE=Path(__file__).resolve().parent
DUAL=HERE.parent/'guest/prepare_guest.py'
DUAL_SHA='fce05eae03895b8d6da5abb800eee5b2ba9953cd59713e80e92e1f9a28a7aa94'
COPY_BYTES=660180992
GROWTH_BYTES=256*1024**2
WORKSPACE_MINIMUM=COPY_BYTES+(256+64+128)*1024**2


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def one(source,old,new):
    if source.count(old)!=1:raise ValueError('exact-one-RAM-variant-source-anchor')
    return source.replace(old,new)


def amend(source):
    source=one(source,"'-cores', '1', '-memory', '2560'","'-cores', '1', '-memory', '1792'")
    source=one(source,"'hw.cpu.arch=x86_64', 'hw.cpu.ncore=1', 'hw.ramSize=2560'","'hw.cpu.arch=x86_64', 'hw.cpu.ncore=1', 'hw.ramSize=1792'")
    source=one(source,'from reuse_avd import seed_private_volume, audit as audit_original_source','from reuse_avd import seed_private_volume, audit as audit_original_source\nfrom ram_watch import RamWatch')
    source=one(source,"'dual_retention.py', 'dual-binding.json',","'dual_retention.py', 'dual-binding.json', 'ram_watch.py',")
    source=one(source,"    if not args.reuse_quarantine or args.retain_stopped_avd:\n        raise ValueError('Workspace disposable-copy method requires original source and no RAM/tmpfs retention')", "    if not args.reuse_quarantine or not args.retain_stopped_avd:\n        raise ValueError('NEW-RAM-copy requires immutable warm source and namespace lease through forensic retention')")
    source=one(source,'    app_attempted = False\n','    app_attempted = False\n    ram_watch = None\n')
    source=one(source,'        parent_minimum = 660180992 + (4 + 256 + 128) * MIB','        parent_minimum = 660180992 + (256 + 64 + 128) * MIB')
    source=one(source,"'scope': 'Workspace copy660180992B+metadata4MiB+new-growth256MiB+floor128MiB initial guard; dynamic exact copy repeated by clone helper; tmp512MiB separately.'", "'scope': 'Workspace FULL resulting forensic copy660180992B+growth256MiB+logs64MiB+floor128MiB; realRAMcopy separately charged to shared memory; tmp512MiB floor.'")
    old="""        receipt['avd_storage'] = {'method': 'NEW-workspace-independent-six-file-sparse-copy', 'path': str(avds),
            'allocated_monitor_cap_bytes': MAX_WRITABLE, 'originals_writable': False, 'RAM_snapshot': False}
"""
    new="""        mount = subprocess.run(['mount', '-t', 'tmpfs', '-o', 'size=6G,mode=0700', 'walkthu-NEW-warm-RAM-AVD', str(avds)],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=min(20,phase_deadline-time.monotonic()))
        receipt['avd_storage'] = {'method': 'NEW-real-private-tmpfs-independent-six-file-copy', 'path': str(avds),
            'mount_exit': mount.returncode, 'filesystem_capacity_bytes': 6*1024**3,
            'allocated_sampled_limit_bytes': 660180992+256*MIB, 'originals_writable': False, 'RAM_snapshot': False,
            'physical_RAM_reserved': False, 'scope': 'normalLinux logicaltmpfs capacity; copy+growth charged to shared memory, no free-space spoof or vendor-check bypass'}
        if mount.returncode:
            raise RuntimeError('NEW-warm-RAM-tmpfs-mount-failed')
"""
    source=one(source,old,new)
    source=one(source,"'method': 'NEW-workspace-independent-six-file-sparse-copy'","'method': 'NEW-real-private-tmpfs-independent-six-file-copy'")
    source=one(source,'projected = after_copy_baseline + 4563402752 + 268435456 + 134217728','projected = after_copy_baseline + 3758096384 + 268435456 + 134217728')
    source=one(source,"        env = os.environ.copy()", "        ram_watch = RamWatch(avds, root).start()\n        env = os.environ.copy()")
    # Keep sampling through result publication and raw retention until all owned
    # guest groups have stopped; the outer copier then checks every MiB itself.
    source=one(source,"        cleanup_error = reap_owned(end) or cleanup_error", "        cleanup_error = reap_owned(end) or cleanup_error\n        if ram_watch is not None:\n            receipt['ram_AVD_watch'] = ram_watch.finish()\n            if receipt['ram_AVD_watch']['failure'] is not None or receipt['ram_AVD_watch']['thread_alive_after_join']:\n                receipt['status'] = 'failed'")
    # The reviewed namespace lease already retains the real mount until this
    # separate bounded forensic copier is finished, including failed app runs.
    source=one(source,'remaining = 120 - (time.monotonic() - before)','remaining = 30 - (time.monotonic() - before)')
    source=one(source,'if quarantine.returncode or time.monotonic() - before > 120:','if quarantine.returncode or time.monotonic() - before > 30:')
    source=one(source,"'--seconds', str(remaining)]), pass_fds", "'--seconds', str(remaining), '--allocated-cap', str(660180992+256*MIB+4*MIB)]), pass_fds")
    return source


def amend_admission(source):
    source=one(source,'660180992 + (4 + 256 + 128) * 1024 ** 2','660180992 + (256 + 64 + 128) * 1024 ** 2')
    return source


def amend_quarantine(source):
    # Only this NEW workspace destination uses the owner128MiB floor; original
    # helper and its original /tmp512MiB contract remain unchanged.
    source=one(source,'< 512 * MIB:','< 128 * MIB:')
    source=one(source,'< estimated_copy + 512 * MIB:','< estimated_copy + 128 * MIB:')
    source=one(source,"'required_reserve_bytes': 512 * MIB","'required_reserve_bytes': 128 * MIB")
    source=one(source,"Quarantine reached parent 512MiB reserve","NEW-workspace-forensic-copy-reached128MiB-floor")
    return source


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for name in ('runtime-source','expected-run-sha256','binding','binding-sha256','dual-binding','dual-binding-sha256','output','run-output-root'):q.add_argument('--'+name,required=True)
    args=q.parse_args()
    if sha(DUAL)!=DUAL_SHA:raise ValueError('exact-reviewed-dual-source-factory-required')
    spec=importlib.util.spec_from_file_location('reviewed_dual_factory',DUAL);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    old=sys.argv;sys.argv=['prepare']+sum(([flag,getattr(args,flag[2:].replace('-','_'))]for flag in ('--runtime-source','--expected-run-sha256','--binding','--binding-sha256','--dual-binding','--dual-binding-sha256','--output','--run-output-root')),[])
    try:
        with contextlib.redirect_stdout(io.StringIO()):module.main()
    finally:sys.argv=old
    out=Path(args.output)
    (out/'run.py').write_text(amend((out/'run.py').read_text()))
    (out/'verify_plan.py').write_text(amend_admission((out/'verify_plan.py').read_text()))
    (out/'quarantine_avd.py').write_text(amend_quarantine((out/'quarantine_avd.py').read_text()))
    shutil.copyfile(HERE/'ram_watch.py',out/'ram_watch.py')
    sources={p.name:sha(p)for p in out.iterdir()if p.suffix=='.py'and p.name!='cleanup_dual.py'or p.name in ('smoke-binding.json','dual-binding.json')}
    for path in out.glob('*.py'):ast.parse(path.read_bytes())
    evidence={'schema':'walkthu-NEW-warm-RAM-AVD-source/v1','release':False,'execution_ready':False,'source_files_sha256':sources,
        'configured_guest_RAM_MiB':1792,'unchanged_QEMU_overhead_MiB':1792,'QEMU_forecast_bytes':3758096384,
        'initial_private_RAM_copy_bytes':COPY_BYTES,'sampled_new_AVD_growth_budget_bytes':GROWTH_BYTES,
        'RAM_filesystem_logical_capacity_bytes':6*1024**3,'physical_RAM_reservation_or_hardquota':False,
        'workspace_full_forensic_copy_logs_floor_bytes':WORKSPACE_MINIMUM,'raw_retention_phase_s':120,'namespace_lease_forensic_phase_s':30,
        'original_SDK_AVD_quarantine_mutated':False,'new_phone_or_paid_dependency':False,'Android_API_boot_JNI_qualified':False,
        'SDK_or_originaldisk_body_read_or_emulator_started':False,'outer_TERM_s':3990,'outer_KILL_grace_s':20}
    (out/'RAM-overlay.json').write_text(json.dumps(evidence,sort_keys=True,indent=2)+'\n');print(json.dumps({'status':'prepared-NEW-RAM-AVD-source-only-unreleased','runtime_source_files':len(sources),'overlay_sha256':sha(out/'RAM-overlay.json')}))


if __name__=='__main__':main()
