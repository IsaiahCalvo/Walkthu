"""Stdlib-only input binding. Never imports/runs project, SDK, Gradle or guest code."""
import ast
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time

ROOT = Path('/workspace/scratch/indoor-native-apk')
CONTROL = Path('/workspace/scratch/indoor-runtime')
OUT = Path(__file__).resolve().parent
EXPECTED = 'f0c96675b321890e82e5d19f985d6e39c2ba03fc'
TARGET_GIT_INDEX_SHA256 = '5f355cebd65aa8ab75d307a33443b82ee2910d5bdfe51cd1975ca569879fd57e'
START = time.monotonic()
LIMIT = START + 120
MIB = 1024**2
TOTAL_BYTES = 0
MISSING = []


def guard():
    if time.monotonic() >= LIMIT: raise TimeoutError('Input-binding120s task cap')


def sha(path):
    global TOTAL_BYTES
    guard(); path = Path(path); h = hashlib.sha256()
    with path.open('rb') as source:
        before = os.fstat(source.fileno())
        if not stat.S_ISREG(before.st_mode): raise ValueError('Not a regular input: '+str(path))
        for chunk in iter(lambda:source.read(MIB),b''):
            guard(); h.update(chunk); TOTAL_BYTES += len(chunk)
        after = os.fstat(source.fileno())
        if (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns): raise ValueError('Input drift during read: '+str(path))
    return h.hexdigest()


def git(*args):
    guard(); return subprocess.check_output([shutil.which('git'),*args],cwd=ROOT,text=True,timeout=max(.1,LIMIT-time.monotonic())).strip()


def main():
    result={'schema':'walkthu-generic-apk-input-binding/v1','status':'pending','project_or_sdk_imports':False,'prebuild_gradle_sdk_or_guest_executed':False}
    plan=json.loads((OUT/'template.unreleased.json').read_bytes()); prior_tools=plan['tools']
    plan['release']=False; plan['source_commit']=EXPECTED
    def save():
        result.update(elapsed_s_lower_bound=time.monotonic()-START,bytes_hashed=TOTAL_BYTES,missing=MISSING)
        (OUT/'binding-result.json').write_text(json.dumps(result,indent=2)+'\n')
    save()
    try:
        os.sched_setaffinity(0,{0})
        if git('rev-parse','HEAD')!=EXPECTED or git('diff','--name-only','HEAD'): raise ValueError('Exact clean Native source required')
        preserved=[str(x) for x in ast.literal_eval(next(n.value for n in ast.parse((CONTROL/'docs/research/generic-native-apk-build/run.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='PRESERVED_GENERATED' for t in n.targets)))]
        untracked=subprocess.check_output([shutil.which('git'),'ls-files','--others','--exclude-standard','-z','--',*plan['source_guard_paths'],*(':(exclude)'+p for p in preserved)],cwd=ROOT,timeout=max(.1,LIMIT-time.monotonic()))
        if untracked: raise ValueError('Unexpected untracked guarded source')
        # Parse the exact build helper; execute only its pure inventory function with
        # stdlib globals/digest. No module imports, main, transport, SDK or tools run.
        build=ROOT/'experiments/android-local-apk/build.py'; tree=ast.parse(build.read_bytes())
        inventory=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='source_inputs')
        scope={'Path':Path,'REPO':ROOT,'digest':sha}
        exec(compile(ast.Module(body=[inventory],type_ignores=[]),str(build)+':source_inputs-only','exec'),scope)
        all_source=scope['source_inputs']()
        plan['source_files_sha256']={p:v for p,v in all_source.items() if not p.startswith('apps/mobile/android/')}
        result['generated_android_initial_sha256']={p:v for p,v in all_source.items() if p.startswith('apps/mobile/android/')}
        target_index=OUT/'target-source-git-objects.json'
        if sha(target_index)!=TARGET_GIT_INDEX_SHA256: raise ValueError('Target Git source metadata changed')
        target_metadata=json.loads(target_index.read_bytes())
        if target_metadata['targetCommit']!=EXPECTED or set(plan['source_files_sha256'])!=set(target_metadata['files']): raise ValueError('Target tracked source closure missing or unexpected; preserve sparse checkout and fail')
        for entry in plan['tools'].values(): entry['sha256']=None
        paths={
          'wrapper':CONTROL/'docs/research/generic-native-apk-build/run.py',
          'binding_source':Path(__file__).resolve(),
          'binding_metadata':OUT/'target-source-git-objects.json',
          'monitor':CONTROL/'docs/research/indoor-final-gate-v12/resource_watch.py',
          'cleanup':CONTROL/'docs/research/indoor-final-gate-v12/run.py',
          'python':Path(sys.executable).resolve(),'git':Path(shutil.which('git')).resolve(),
          'node':Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'),
          'npm':Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/npm'),
          'build':build,'inspect':ROOT/'experiments/android-local-apk/inspect.py',
          'sdk_fingerprint':ROOT/'node_modules/expo-updates/utils/build/createUpdatesResources.js',
          'expo_cli':ROOT/'node_modules/expo/bin/cli',
          'autolinking_cli':ROOT/'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js'}
        local_dirs=[ROOT/'experiments/android-local-apk',ROOT/'experiments/basalt-vio-reactor',ROOT/'experiments/go-webview-vio-bridge',ROOT/'apps/mobile/modules/walkthu-indoor-capture/stage-b']
        pending=[build,paths['inspect']]; seen=set(); imports=[]
        while pending:
            path=pending.pop()
            if path in seen: continue
            if not path.is_file(): MISSING.append(str(path)); continue
            seen.add(path); paths['python_helper_'+str(len(seen))]=path
            for n in ast.walk(ast.parse(path.read_bytes())):
                names=([a.name for a in n.names] if isinstance(n,ast.Import) else [n.module] if isinstance(n,ast.ImportFrom) and n.module else [])
                for name in names:
                    matches=[d/(name.split('.')[0]+'.py') for d in local_dirs if (d/(name.split('.')[0]+'.py')).is_file()]
                    if len(matches)>1: raise ValueError('Ambiguous local Python helper: '+name)
                    if matches: imports.append({'from':str(path),'import':name,'resolved':str(matches[0])}); pending+=matches
                    elif name.split('.')[0] not in sys.stdlib_module_names: raise ValueError('Unresolved non-stdlib Python import: '+name+' in '+str(path))
        result['python_local_import_edges']=imports
        base=Path('/workspace/scratch/android-local-apk-delivery');tools=Path('/workspace/scratch/walkthu-android-stage-b/tools')
        jdk=tools/'unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1';gradle=tools/'unpack-gradle-9/gradle-9.0.0';ndk=base/'tools/android-ndk-r27b';sdk=base/'sdk';cmake=base/'tools/cmake-3.31.6'
        actual_tools=[jdk/'release',jdk/'bin/java',jdk/'bin/javac',jdk/'lib/server/libjvm.so',gradle/'bin/gradle',gradle/'lib/gradle-launcher-9.0.0.jar',ndk/'source.properties',ndk/'toolchains/llvm/prebuilt/linux-x86_64/bin/clang',cmake/'bin/cmake',Path('/workspace/scratch/basalt-runtime-external/tools-venv/bin/ninja'),Path('/etc/ssl/certs/java/cacerts'),sdk/'build-tools/36.0.0/source.properties',sdk/'build-tools/36.0.0/aapt2',sdk/'build-tools/36.0.0/lib/d8.jar',sdk/'build-tools/36.0.0/lib/apksigner.jar',sdk/'build-tools/36.0.0/zipalign',sdk/'platforms/android-36/android.jar',sdk/'platforms/android-36/source.properties']
        actual_tools+=list((ROOT/'node_modules/expo-updates/utils/build').glob('*.js'))
        actual_tools+=[ROOT/'node_modules'/name/'package.json' for name in ['expo','expo-updates','expo-modules-autolinking','@expo/cli','@expo/fingerprint','react-native','@react-native/gradle-plugin']]
        for i,path in enumerate(actual_tools): paths['sdk_tool_'+str(i)]=path
        plan['tools']={}
        for name,path in paths.items():
            if not path.is_file(): MISSING.append(str(path)); continue
            plan['tools'][name]={'path':str(path),'resolved_path':str(path.resolve()),'bytes':path.stat().st_size,'sha256':sha(path)}
        if set(plan['tools']) != set(prior_tools) | {'binding_source','binding_metadata'}: raise ValueError('Selected tool/helper role closure changed')
        for name, entry in prior_tools.items():
            current=plan['tools'][name]
            if any(current[k]!=entry[k] for k in ('path','resolved_path','bytes','sha256')): raise ValueError('Previously verified selected tool/helper identity changed: '+name)
        if MISSING: raise ValueError('Input closure missing; do not widen sparse checkout or acquire anything')
        plan['asset_files_sha256']={}; result['verified_assets']=[]
        expected=plan['known_manifest_bindings']; known={'WALKTHU_VIO_ASSETS_DIR':'e5cd3a83e7da0d49cc0ed6cf3d4d0a3679c1b7fa014f2ce9a8ceb065bf9629ae','WALKTHU_ORIGINAL_FLOW_ASSETS_DIR':expected['original_flow'],'WALKTHU_GENERIC_FLOW_ASSETS_DIR':expected['generic_flow']}
        for key,pin in known.items():
            root=Path(plan['environment'][key]); manifests=list(root.rglob('manifest.json'))
            if root.is_symlink() or len(manifests)!=1: raise ValueError('Exact regular asset root/manifest required')
            manifest=manifests[0]; got=sha(manifest)
            if got!=pin: raise ValueError('Published manifest identity differs')
            v=json.loads(manifest.read_bytes()); fields=v['files']; actual=list(root.rglob('*'))
            if any(p.is_symlink() or not(p.is_file()or p.is_dir()) for p in actual): raise ValueError('Asset link/special file')
            regular={p for p in actual if p.is_file()}
            if regular!={manifest}|{manifest.parent/name for name in fields}: raise ValueError('Unexpected asset file inventory')
            plan['asset_files_sha256'][str(manifest)]=got
            for name,meta in fields.items():
                p=manifest.parent/name
                if Path(name).name!=name or p.stat().st_size!=meta['bytes'] or sha(p)!=meta['sha256']: raise ValueError('Actual asset body mismatch: '+name)
                plan['asset_files_sha256'][str(p)]=meta['sha256']
            result['verified_assets'].append({'environment_key':key,'manifest_sha256':pin,'files':len(fields),'bytes':sum(m['bytes']for m in fields.values()),'all_actual_body_hashes_match':True})
        gradle_source=(ROOT/'apps/mobile/modules/walkthu-vio-assets/android/build.gradle').read_text()
        for name,pin in [('expectedOriginalFlowManifestSha256',expected['original_flow']),('expectedGenericFlowManifestSha256',expected['generic_flow'])]:
            if re.findall(r'^def '+name+r" = '([0-9a-f]{64})'$",gradle_source,re.M)!=[pin]: raise ValueError('Actual native manifest source pin mismatch')
        artifact=(ROOT/'experiments/basalt-generic-native-worker/software-artifact.mjs').read_text()
        if re.findall(r"PROCESSING_IMPLEMENTATION_SHA256='([0-9a-f]{64})'",artifact)!=[expected['generic_processing']]: raise ValueError('Actual generic processing source mismatch')
        aliases=[ROOT/'node_modules',ROOT/'apps/mobile/node_modules',ROOT/'apps/mobile/android/app/build/intermediates',Path('/tmp/walkthu-preserved-native-intermediates-2000/merged_native_libs/release/mergeReleaseNativeLibs/out/lib'),sdk/'platforms',sdk/'build-tools',sdk/'licenses',sdk/'ndk/27.1.12297006',cmake/'bin/cmake',cmake/'bin/ninja',cmake/'share']
        plan['preserved_aliases']={str(p):os.readlink(p) for p in aliases if p.is_symlink()}
        result['retained_alias_observations']=[{'path':str(p),'exists':p.exists(),'is_symlink':p.is_symlink(),'target':os.readlink(p)if p.is_symlink()else None}for p in aliases]
        if any(not p.exists()for p in aliases): raise ValueError('Required retained alias/input absent')
        result['preserved_generated_build_dirs']=[{'path':name,'exists':(ROOT/name).is_dir(),'source':'exact fixed-wrapper exclusion'}for name in preserved]
        if not all(x['exists']for x in result['preserved_generated_build_dirs']): raise ValueError('Preserved generated build directory missing')
        for key in ('EXPO_UPDATES_FINGERPRINT_OVERRIDE','EXPO_UPDATES_WORKFLOW_OVERRIDE'):
            if key in os.environ: raise ValueError('Forbidden SDK override present; value not read/reported')
        if git('rev-parse','HEAD')!=EXPECTED or git('diff','--name-only','HEAD'): raise ValueError('Source changed while binding')
        plan['binding_observation']={'source_only':True,'release':False,'observed_wall_s':time.monotonic()-START,'resource_admission':'not-current; must be measured fresh at release','source_helper':'same pure source_inputs inventory as actual current build.py; generated Android excluded from immutable source map'}
        raw=(json.dumps(plan,indent=2)+'\n').encode();(OUT/'plan.unreleased.json').write_bytes(raw)
        result.update(status='bound-unreleased-not-executed',plan_sha256=hashlib.sha256(raw).hexdigest(),source_files=len(plan['source_files_sha256']),tools=len(plan['tools']),asset_files=len(plan['asset_files_sha256']),source_commit=EXPECTED,python_executable=str(Path(sys.executable).resolve()),wrapper_sha256=sha(paths['wrapper']))
    except BaseException as error: result.update(status='failed-binding-no-execution',error=repr(error))
    finally: save()
    print(json.dumps({k:v for k,v in result.items()if k not in('python_local_import_edges','retained_alias_observations','generated_android_initial_sha256')}))
    return 0 if result['status']=='bound-unreleased-not-executed' else 1


if __name__=='__main__':raise SystemExit(main())
