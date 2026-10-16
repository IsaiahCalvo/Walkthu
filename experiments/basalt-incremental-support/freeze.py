"""Own current-checkout source guards; frozen external objects stay absolute."""
import argparse,hashlib,json,re,subprocess,shutil,sys
from pathlib import Path
from prepare import HERE

sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def actual(path):
    value=Path(path);parts=value.parts
    matches=[i for i in range(len(parts)-1)if parts[i:i+2]==('experiments','basalt-incremental-support')]
    if len(matches)>1:raise ValueError('Ambiguous current owned source')
    if not matches:return value
    relative=parts[matches[0]+2:]
    if not relative or any(p in {'.','..'}for p in relative):raise ValueError('Invalid owned source mapping')
    result=HERE.joinpath(*relative)
    if not result.resolve().is_relative_to(HERE.resolve()):raise ValueError('Owned mapping escapes current checkout')
    return result


def verify(path):
    result=json.loads(Path(path).read_text())
    if any(sha(actual(name))!=digest for name,digest in result['files_sha256'].items()):raise ValueError('Frozen input/source changed')
    for name,digest in result.get('current_import_sources_sha256',{}).items():
        path=HERE.parent.parent/name
        if not path.resolve().is_relative_to(HERE.parent.parent.resolve())or sha(path)!=digest:raise ValueError('Executing transitive import changed')
    return result


def source_snapshot():
    return {str(path.relative_to(HERE)):sha(path)for path in sorted(HERE.rglob('*'))if path.is_file()
            and 'results'not in path.parts and 'history'not in path.parts and '__pycache__'not in path.parts
            and path.name not in {'method-freeze.json','runtime-freeze.json'}}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('phase',choices=['method','runtime']);args=parser.parse_args()
    if args.phase=='method':
        verify(HERE/'component-freeze.json')
        plan=json.loads((HERE/'results/build-plan.json').read_text())
        paths={str(HERE/name):digest for name,digest in source_snapshot().items()}
        def add(path,digest):
            if str(path)in paths and paths[str(path)]!=digest:raise ValueError('Conflicting authoritative method hash')
            if sha(path)!=digest:raise ValueError('Input differs before method freeze')
            paths[str(path)]=digest
        for path,digest in plan['external_inputs_sha256'].items():add(path,digest)
        imported={}
        for path in [HERE/'results/build-plan.json',HERE.parent/'basalt-support-observer/execution.py',
                     *[HERE.parent/'basalt-vio-reactor'/name for name in ['client.mjs','inputs.cjs','sequence.cjs','host.ts','run.cjs','prepare.cjs','processes.py','supervise.py']],
                     *[HERE.parent/'basalt-vio-wasm'/name for name in ['build.py','prepare.py','replay.py']],
                     HERE.parent/'basalt-vio-browser/host.ts',HERE.parent/'basalt-vio-browser/source-receipt.json']:
            add(path,sha(path))
            if path.is_relative_to(HERE.parent.parent)and not path.is_relative_to(HERE):imported[str(path.relative_to(HERE.parent.parent))]=sha(path)
        baseline_receipt=Path('/workspace/scratch/basalt-vio-wasm-external/build-stage2.json')
        add(baseline_receipt,'512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48')
        for name,digest in json.loads(baseline_receipt.read_text())['source_freeze'].items():
            path=HERE.parent/'basalt-vio-wasm'/name;add(path,digest)
            imported[str(path.relative_to(HERE.parent.parent))]=digest
        cached=Path('/workspace/scratch/basalt-vio-browser-external')
        shim_receipt=HERE.parent/'basalt-vio-browser/source-receipt.json'
        add(cached/'source-receipt.json',sha(shim_receipt))
        for name,identity in json.loads(shim_receipt.read_text())['files'].items():add(cached/'source'/name,identity['sha256'])
        # These are reused tools, not downloads or execution. Pin actual wrappers,
        # package source and executable bytes rather than a version string alone.
        for root in [Path('/workspace/Walkthu/node_modules/esbuild'),Path('/workspace/Walkthu/node_modules/@esbuild/linux-x64'),Path('/workspace/Survey/node_modules/playwright'),Path('/workspace/Survey/node_modules/playwright-core')]:
            for path in root.rglob('*'):
                if path.is_file():add(path.resolve(),sha(path.resolve()))
        for path in [Path(shutil.which('node')).resolve(),Path(sys.executable).resolve(),Path('/workspace/.cache/ms-playwright/chromium-1217/chrome-linux64/chrome'),Path('/workspace/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell')]:
            add(path,sha(path))
        result={'kind':'full source/method before compiler or sensor rows','files_sha256':paths,
                'source_snapshot':source_snapshot(),'current_import_sources_sha256':imported,'protocol_sha256':sha(HERE/'protocol.md'),
                'queries_per_runtime':787,'new_download_bytes':0,'native_qualified_positions':0}
        target=HERE/'method-freeze.json'
    else:
        method=verify(HERE/'method-freeze.json');verify(HERE/'component-freeze.json')
        build=json.loads((HERE/'results/build.json').read_text())
        if not build.get('completed')or not build.get('within_budget')or not build.get('no_child_running'):raise ValueError('Successful bounded build required')
        paths={str(HERE/'method-freeze.json'):sha(HERE/'method-freeze.json'),str(HERE/'results/build.json'):sha(HERE/'results/build.json')}
        for artifact in build['artifacts'].values():
            if sha(artifact['path'])!=artifact['sha256']:raise ValueError('New compiled artifact changed')
            paths[artifact['path']]=artifact['sha256']
        output=subprocess.run(['ldd',build['artifacts']['support-native']['path']],text=True,capture_output=True,check=True).stdout
        libraries={Path(name).resolve()for name in re.findall(r'(?:=>\s*)?(/[^\s]+)',output)if Path(name).is_file()}
        for path in libraries:paths[str(path)]=sha(path)
        result={'kind':'actual compiled runtime before fixed7case rows','files_sha256':paths,
                'method_sha256':sha(HERE/'method-freeze.json'),'observed_native_dynamic_libraries':[str(path)for path in sorted(libraries)],
                'native_qualified_positions':0,'compiler_or_numerical_replay_by_this_command':False}
        target=HERE/'runtime-freeze.json'
    target.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'phase':args.phase,'sha256':sha(target),'leaves':len(result['files_sha256'])}))


if __name__=='__main__':main()
