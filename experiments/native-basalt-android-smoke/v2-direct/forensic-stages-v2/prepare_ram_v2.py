#!/usr/bin/env python3
"""MIT. Source-only derivation; new output only, no original SDK/AVD reads or launch."""
import ast,contextlib,difflib,hashlib,importlib.util,io,json,shutil,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=HERE.parent/'ram-warm-guest/prepare_ram.py'
BASE_SHA='cbb0c84cbe55a33708ee52e95cd1f3b71dfd7e067e6557c97456264aaa77969a'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def one(source,old,new):
    if source.count(old)!=1:raise ValueError('exact-one-forensic-v2-source-anchor')
    return source.replace(old,new)

def amend(source):
    source=one(source,'from ram_watch import RamWatch','from ram_watch import RamWatch\nfrom forensic_stages_v2 import ForensicStages')
    source=one(source,"'dual_retention.py', 'dual-binding.json', 'ram_watch.py',","'dual_retention.py', 'dual-binding.json', 'ram_watch.py', 'forensic_stages_v2.py',")
    old="""                    before = time.monotonic()
                    image = SDK / 'system-images/android-35/default/x86_64'
                    source_identity = {'emulator_launcher_sha256': digest(SDK / 'emulator/emulator')}
                    for name in ('system.img', 'vendor.img', 'kernel-ranchu', 'ramdisk.img', 'build.prop'):
                        source_identity[name + '_sha256'] = digest(image / name)
                    (root / 'quarantine-source-identity.json').write_text(json.dumps(source_identity, indent=2) + '\\n')
                    remaining = 30 - (time.monotonic() - before)
                    if remaining <= 0:
                        raise TimeoutError('Quarantine input verification consumed allowance')
"""
    new="""                    def forensic_observe():
                        observed = memory()
                        return {'anon_shmem_kernel_bytes': sum(observed['stat'][k] for k in ('anon', 'shmem', 'kernel')),
                            'events': {k: int(v) for k, v in (line.split() for line in observed['events'].splitlines())},
                            'workspace_free_bytes': __import__('shutil').disk_usage('/workspace').free,
                            'tmp_free_bytes': __import__('shutil').disk_usage('/tmp').free}
                    stages = ForensicStages(started, forensic_observe)
                    outer['forensic_stages_v2'] = stages.facts
                    stages.begin_postguard()
                    image = SDK / 'system-images/android-35/default/x86_64'
                    source_identity = {'emulator_launcher_sha256': stages.digest(SDK / 'emulator/emulator')}
                    for name in ('system.img', 'vendor.img', 'kernel-ranchu', 'ramdisk.img', 'build.prop'):
                        source_identity[name + '_sha256'] = stages.digest(image / name)
                    (root / 'quarantine-source-identity.json').write_text(json.dumps(source_identity, indent=2) + '\\n')
                    stages.finish_postguard()
                    remaining = stages.begin_copy()
                    before = stages.copy_started
"""
    source=one(source,old,new)
    source=one(source,'quarantine.wait(timeout=remaining)','quarantine.wait(timeout=stages.remaining_copy())')
    source=one(source,"                    if quarantine.returncode or time.monotonic() - before > 30:\n                        raise RuntimeError('Quarantine command/cap failed')",'                    stages.finish_copy(quarantine.returncode)')
    return source

def main():
    if sha(BASE)!=BASE_SHA:raise ValueError('original-RAM-preparer-source-mismatch')
    if '--output'not in sys.argv:raise ValueError('explicit-new-output-required')
    out=Path(sys.argv[sys.argv.index('--output')+1])
    if out.exists():raise ValueError('only-new-nonexistent-output-accepted')
    spec=importlib.util.spec_from_file_location('frozen_prepare_ram',BASE);base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
    with contextlib.redirect_stdout(io.StringIO()):base.main()
    path=out/'run.py';original=path.read_text();current=amend(original);ast.parse(current);path.write_text(current)
    shutil.copyfile(HERE/'stages.py',out/'forensic_stages_v2.py')
    prior=(out/'RAM-overlay.json').read_bytes();metadata=json.loads(prior)
    metadata.update(schema='walkthu-NEW-warm-RAM-AVD-source/v2',release=False,execution_ready=False,
        source_files_sha256={p.name:sha(p)for p in out.iterdir()if p.suffix=='.py'and p.name!='cleanup_dual.py'or p.name in ('smoke-binding.json','dual-binding.json')},
        prior_overlay_sha256=hashlib.sha256(prior).hexdigest(),independent_SDK_postguard_cap_s=60,
        namespace_lease_forensic_phase_s=30,conservative_outer_allowance_s=3870,admission_reserved_from_3990_s=120,
        final_cleanup_publication_reserve_s=30,source_derivation={'original_run_sha256':hashlib.sha256(original.encode()).hexdigest(),
        'current_run_sha256':sha(path),'original_prepare_ram_sha256':BASE_SHA,'reversible_ndiff':list(difflib.ndiff(original.splitlines(True),current.splitlines(True)))})
    (out/'RAM-overlay.json').write_text(json.dumps(metadata,indent=2,sort_keys=True)+'\n')
    print(json.dumps({'status':'source-only-UNRELEASED-forensic-v2','overlay_sha256':sha(out/'RAM-overlay.json')}))
if __name__=='__main__':main()
