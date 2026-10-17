"""MIT. Reuse exact reviewed independent-copy guest owner, only replace collector.

No SDK/disk/native/APK reads or execution. Cleanup stays byte-for-byte unchanged;
its old generic log labels now hold this NEW run's one Level2 journal and logcat.
"""
import argparse,contextlib,hashlib,importlib.util,io,json,shutil,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
PARENT=Path('/workspace/scratch/indoor-runtime/experiments/native-basalt-android-smoke/guest')
FACTORY_SHA='819a0bdfe89b19e73375da4f506428c822ce4fa01fbd4439b3d6fb9505b4295c'
CLEANUP_SHA='5a1762aa7d4048b7e0f704f8397f5a921e2eb8f6d4ee23cb5a4f05171c5cc08b'


def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for n in ('runtime-source','expected-run-sha256','binding','binding-sha256','output','run-output-root'): q.add_argument('--'+n,required=True)
    a=q.parse_args();raw=Path(a.binding).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=a.binding_sha256: raise ValueError('exact-Service-binding')
    binding=json.loads(raw)
    if set(binding)!= {'artifact_sha256','case_sha256','level1_proof_sha256'}: raise ValueError('explicit-Service-Level1-binding')
    if any(type(x)is not str or len(x)!=64 or any(c not in '0123456789abcdef'for c in x)for x in binding.values()): raise ValueError('canonical-Service-digests')
    factory=PARENT/'prepare_workspace_runtime.py';cleanup=PARENT/'cleanup_new_avd.py'
    if sha(factory)!=FACTORY_SHA or sha(cleanup)!=CLEANUP_SHA: raise ValueError('exact-reviewed-copy-and-cleanup-source')
    # Parent input is a compatibility transport pair, not an ABI1 runtime proof.
    out=Path(a.output);compat=out.parent/(out.name+'-transport-binding.json')
    with compat.open('x')as f:json.dump({k:binding[k]for k in ('artifact_sha256','case_sha256')},f)
    spec=importlib.util.spec_from_file_location('exact_Service_guest_factory',factory);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    old=sys.argv;sys.argv=['prepare','--runtime-source',a.runtime_source,'--expected-run-sha256',a.expected_run_sha256,
        '--binding',str(compat),'--binding-sha256',sha(compat),'--output',a.output,'--run-output-root',a.run_output_root]
    try:
        with contextlib.redirect_stdout(io.StringIO()):m.main()
    finally:sys.argv=old
    run=(out/'run.py').read_text();anchor="'guest_collector.py', 'native_smoke.py', 'smoke-binding.json',"
    if run.count(anchor)!=1:raise ValueError('exact-runtime-source-list-anchor')
    (out/'run.py').write_text(run.replace(anchor,anchor+" 'service_parser.py', 'service-binding.json',"))
    shutil.copyfile(HERE/'collector.py',out/'guest_collector.py');shutil.copyfile(HERE/'service_parser.py',out/'service_parser.py')
    (out/'service-binding.json').write_bytes(raw);shutil.copyfile(cleanup,out/'cleanup_service.py')
    sources={p.name:sha(p)for p in out.iterdir()if p.suffix=='.py'and p.name!='cleanup_service.py'or p.name in ('smoke-binding.json','service-binding.json')}
    meta={'schema':'walkthu-V2-Service-guest-overlay/v1','release':False,'source_files_sha256':sources,
        'factory_sha256':FACTORY_SHA,'cleanup_sha256':CLEANUP_SHA,'cleanup_byte_identical_to_reviewed_original':True,
        'source_AVD_SDK_quarantine_modified':False,'independent_six_file_copy':True,'parent_minimum_bytes':1067028480,
        'instrumentation_phase_s':900,'retention_phase_s':120,'outer_TERM_s':3990,'outer_KILL_grace_s':20,'raw_journal_count':1,
        'automatic_cleanup':False,'Android_executed':False}
    (out/'service-overlay.json').write_text(json.dumps(meta,indent=2)+'\n')
    print(json.dumps({'status':'source-overlay-only-unreleased','overlay_sha256':sha(out/'service-overlay.json')}))


if __name__=='__main__':main()
