"""MIT. Run unchanged candidate binder with an explicit identical-byte path join.

Source/hash preparation only. Requires the parent's exact source/resource lease;
never starts a compiler, SDK utility, emulator, JNI or production admission.
"""
import hashlib,importlib.util,json,pathlib,sys
from api_source_paths import rebind_tested_sources
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
OLD_ROOT=pathlib.Path('/workspace/scratch/native-basalt-model-directory/apps/mobile/modules/walkthu-native-basalt')
CURRENT_ROOT=ROOT/'apps/mobile/modules/walkthu-native-basalt'
SOURCE=ROOT/'experiments/native-basalt-android-smoke/v2-direct/model-directory-rebuild/bind_candidate.py'
SOURCE_SHA='8ba7a10005c80b9602aa84d8d8f75f0733e816e889330232e56840ea7bcde016'
def pin(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
    if pin(SOURCE)['sha256']!=SOURCE_SHA:raise ValueError('unchanged-original-binder-source-required')
    if '--output'not in sys.argv:raise ValueError('explicit-new-output')
    destination=pathlib.Path(sys.argv[sys.argv.index('--output')+1]).absolute()
    if destination.exists()or not destination.parent.is_dir():raise ValueError('new-output-in-existing-owned-root')
    intermediate=destination.with_name(destination.stem+'-original-binder.json')
    if intermediate.exists():raise ValueError('new-original-binder-output')
    spec=importlib.util.spec_from_file_location('unchanged_current_API_candidate_binder',SOURCE)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    original_join=module.join_tested_sources;transitions=[]
    def current_join(plan,tested):
        if pathlib.Path(plan['module_root'])!=CURRENT_ROOT or pathlib.Path(plan['source_root'])!=CURRENT_ROOT/'android/src/main/java':
            raise ValueError('fixed-current-canonical-module-only')
        mapped,proof=rebind_tested_sources(tested,OLD_ROOT,CURRENT_ROOT,23);transitions.extend(proof)
        return original_join(plan,mapped)
    module.join_tested_sources=current_join
    argv=sys.argv[:];sys.argv[sys.argv.index('--output')+1]=str(intermediate)
    try:module.main()
    finally:sys.argv=argv
    result=json.loads(intermediate.read_bytes())
    if len(transitions)!=23 or result['release']is not False or result['Android_execution']is not False:
        raise ValueError('complete-current-source-transition-and-unreleased-required')
    result['API_source_path_transition']={'protocol':'walkthu-identical-tested-source-path-transition/v1',
        'scope':'Actual prior API compiler source bytes, freshly equal current source paths. No current Android execution or pathname equivalence inferred.',
        'old_root':str(OLD_ROOT),'current_root':str(CURRENT_ROOT),'entries':transitions,
        'Android_or_runtime_proof':False,'original_binder_output':pin(intermediate)}
    result['inputs'] += [pin(HERE/'bind-current.py'),pin(HERE/'api_source_paths.py'),pin(SOURCE),pin(intermediate)]
    with destination.open('x')as out:out.write(json.dumps(result,indent=2,sort_keys=True)+'\n')
    print(json.dumps({'status':'bound-current-source-unreleased-no-build-or-guest','plan':pin(destination),'source_transition_count':23}))
if __name__=='__main__':main()
