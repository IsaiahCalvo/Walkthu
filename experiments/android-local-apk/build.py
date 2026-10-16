#!/usr/bin/env python3
"""MIT. Free local one-ABI build; artifacts and Gradle writes stay external/ignored."""
import argparse
import datetime
import hashlib
import json
import os
import re
from pathlib import Path
import signal
import subprocess
import sys
import time
import uuid
import zipfile
from apk_assets import verify_assets
from original_flow_assets import source_pin, verify_directory
from generic_flow_assets import source_pin as generic_source_pin, verify_directory as verify_generic_directory

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
BASE = Path('/workspace/scratch/android-local-apk-delivery')
TOOLS = Path('/workspace/scratch/walkthu-android-stage-b/tools')
sys.dont_write_bytecode = True
sys.path[:0] = [str(REPO/'experiments/basalt-vio-reactor'),
                str(REPO/'experiments/go-webview-vio-bridge'),
                str(REPO/'apps/mobile/modules/walkthu-indoor-capture/stage-b')]
from build_processes import remember, cleanup
from reaping import enable_subreaper, cleanup_adopted
import transport
from transport import Transport

# Existing PDF dependency resolves its public OSS artifacts through JitPack.
# TLS verification and the inherited managed proxy remain intact.
transport.OFFICIAL_HOSTS = transport.OFFICIAL_HOSTS | {'jitpack.io', 'www.jitpack.io'}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def task_abis(log):
    # Actual task headers or dry-run task lines, not unused configuration prose.
    return sorted(set(re.findall(
        r'^(?:> Task )?:\S*:(?:configureCMake|buildCMake)[^\s\[]*\[(arm64-v8a|armeabi-v7a|x86_64|x86)\]',
        log, re.MULTILINE)))


def watch_build(child, timeout, owned):
    # Native compilation does not need the replay harness's 100ms sampling.
    # Retain PID/start-tick ownership; final group/subreaper cleanup still runs.
    deadline = time.monotonic() + timeout
    while True:
        remember(child, owned)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired(child.args, timeout)
        try:
            return child.wait(timeout=min(1.0, remaining))
        except subprocess.TimeoutExpired:
            pass


def source_inputs():
    paths = ['package.json', 'package-lock.json', 'apps/mobile/app.json',
             'apps/mobile/app.config.ts', 'apps/mobile/package.json']
    paths += [str(p.relative_to(REPO)) for pattern in ['*.js', '*.cjs', '*.json']
              for p in (REPO/'apps/mobile').glob(pattern) if p.is_file()]
    paths += [str(p.relative_to(REPO)) for p in (REPO/'apps/mobile/assets').rglob('*') if p.is_file()]
    for folder in ['apps/mobile/src', 'apps/mobile/modules', 'apps/mobile/plugins', 'packages/shared/src',
                   'apps/mobile/android', 'experiments/native-worker-vio', 'experiments/visual-features',
                   'experiments/original-flow-native-runtime', 'experiments/basalt-frontend-pipeline',
                   'experiments/public-worker-vio', 'experiments/go-webview-vio-bridge',
                   'experiments/native-auxiliary-adapter', 'experiments/basalt-generic-context',
                   'experiments/basalt-generic-native-worker', 'experiments/basalt-native-quality']:
        paths += [str(p.relative_to(REPO)) for p in (REPO/folder).rglob('*')
                  if p.is_file() and not any(part in {'build', '.gradle', '.cxx'} for part in p.relative_to(REPO/folder).parts)
                  and (p.suffix in {'.ts', '.tsx', '.kt', '.kts', '.java', '.gradle', '.xml', '.properties', '.cjs', '.mjs', '.js'}
                       or p.name in {'package.json', 'expo-module.config.json'})]
    return {p: digest(REPO/p) for p in sorted(set(paths))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['help', 'planRelease', 'assembleRelease'])
    parser.add_argument('--abi', choices=['arm64-v8a', 'x86_64'], default='arm64-v8a',
                        help='One Android ABI; x86_64 is for a separate cloud emulator build.')
    parser.add_argument('--self-test', action='store_true',
                        help='Explicitly embed the isolated local indoor self-test entry.')
    parser.add_argument('--jvm-heap-mib', type=int, default=3072,
                        help='Local build JVM maximum heap; default unchanged.')
    parser.add_argument('--jvm-metaspace-mib', type=int, default=1536,
                        help='Local build JVM maximum metaspace; default unchanged.')
    parser.add_argument('--cap-seconds', type=int,
                        help='Optional shorter whole-build deadline; cannot extend the normal action allowance.')
    args = parser.parse_args()
    if not 256 <= args.jvm_heap_mib <= 4096 or not 256 <= args.jvm_metaspace_mib <= 2048:
        raise ValueError('Build JVM resource limits outside supported engineering range')
    action = args.action
    cap = 3600 if action == 'assembleRelease' else 900
    if args.cap_seconds is not None:
        if not 30 <= args.cap_seconds <= cap:
            raise ValueError('Shorter build deadline outside the action allowance')
        cap = args.cap_seconds
    started = time.monotonic()
    folder = BASE/'builds'/str(uuid.uuid4())
    folder.mkdir(parents=True)
    receipt = {'status': 'running', 'action': action, 'cap_s': cap,
               'started_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'paid_build_service': False, 'device_execution': False,
               'abi': args.abi, 'apk': None,
               'self_test_requested': args.self_test,
               'process_sampling_interval_s': 1.0,
               'jvm_heap_mib': args.jvm_heap_mib, 'jvm_metaspace_mib': args.jvm_metaspace_mib,
               'node_heap_options': os.environ.get('NODE_OPTIONS'),
               'updates_resources_refresh': 'createReleaseUpdatesResources forced fresh; upstream only tracks path strings',
               'cpu_affinity': sorted(os.sched_getaffinity(0))}
    receipt['runner_sha256'] = digest(Path(__file__).resolve())
    receipt['asset_verifier_sha256'] = digest(HERE/'apk_assets.py')
    receipt['original_flow_verifier_sha256'] = digest(HERE/'original_flow_assets.py')
    receipt['generic_flow_verifier_sha256'] = digest(HERE/'generic_flow_assets.py')
    receipt['process_helper_sha256'] = digest(HERE/'build_processes.py')
    child, proxy, owned = None, None, set()
    assets_dir = os.environ.get('WALKTHU_VIO_ASSETS_DIR')
    original_flow_dir = os.environ.get('WALKTHU_ORIGINAL_FLOW_ASSETS_DIR')
    original_flow_pin = None
    generic_flow_dir = os.environ.get('WALKTHU_GENERIC_FLOW_ASSETS_DIR')
    generic_flow_pin = None
    def save():
        (folder/'receipt.json').write_text(json.dumps(receipt, indent=2)+'\n')
    save()
    try:
        if action != 'help' and not assets_dir:
            raise ValueError('The offline tracking APK requires WALKTHU_VIO_ASSETS_DIR')
        if assets_dir:
            receipt['assets_before'] = verify_assets(assets_dir)
        if original_flow_dir:
            original_flow_pin = source_pin()
            receipt['original_flow_assets_before'] = verify_directory(original_flow_dir, original_flow_pin)
        if generic_flow_dir:
            generic_flow_pin = generic_source_pin()
            receipt['generic_flow_assets_before'] = verify_generic_directory(generic_flow_dir, generic_flow_pin)
        receipt['subreaper'] = enable_subreaper()
        jdk = TOOLS/'unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1'
        gradle = TOOLS/'unpack-gradle-9/gradle-9.0.0/bin/gradle'
        ndk = BASE/'tools/android-ndk-r27b'
        cmake_source = Path('/workspace/scratch/basalt-runtime-external/tools-venv/lib/python3.12/site-packages/cmake/data')
        ninja = Path('/workspace/scratch/basalt-runtime-external/tools-venv/bin/ninja')
        cmake = BASE/'tools/cmake-3.31.6'
        (cmake/'bin').mkdir(parents=True, exist_ok=True)
        for name, target in [('cmake', cmake_source/'bin/cmake'), ('ctest', cmake_source/'bin/ctest'),
                             ('cpack', cmake_source/'bin/cpack'), ('ninja', ninja)]:
            link = cmake/'bin'/name
            if not link.exists(): link.symlink_to(target)
            if link.resolve() != target.resolve(): raise ValueError('Unexpected CMake tool link')
        share = cmake/'share'
        if not share.exists(): share.symlink_to(cmake_source/'share', target_is_directory=True)
        if 'Pkg.Revision = 27.1.12297006' not in (ndk/'source.properties').read_text():
            raise ValueError('Unexpected NDK revision')
        sdk = BASE/'sdk'
        sdk.mkdir(exist_ok=True)
        for name, target in [('platforms', TOOLS/'sdk/platforms'),
                             ('build-tools', TOOLS/'sdk/build-tools'),
                             ('licenses', TOOLS/'sdk/licenses')]:
            link = sdk/name
            if not link.exists(): link.symlink_to(target, target_is_directory=True)
            if link.resolve() != target.resolve(): raise ValueError('Unexpected SDK link')
        (sdk/'ndk').mkdir(exist_ok=True)
        ndk_link = sdk/'ndk/27.1.12297006'
        if not ndk_link.exists(): ndk_link.symlink_to(ndk, target_is_directory=True)
        if ndk_link.resolve() != ndk.resolve(): raise ValueError('Unexpected SDK NDK link')
        gradle_home = BASE/'gradle-home'
        gradle_home.mkdir(exist_ok=True)
        (gradle_home/'gradle.properties').write_text(
            'org.gradle.java.installations.auto-download=false\n'
            'android.builder.sdkDownload=false\n'
            'org.gradle.workers.max=1\norg.gradle.parallel=false\n'
            'org.gradle.jvmargs=-Xmx'+str(args.jvm_heap_mib)+'m -XX:MaxMetaspaceSize='+str(args.jvm_metaspace_mib)+'m -Dfile.encoding=UTF-8\n'
            'kotlin.compiler.execution.strategy=in-process\n'
            'org.gradle.java.installations.paths='+str(jdk)+'\n')
        android = REPO/'apps/mobile/android'
        (android/'local.properties').write_text('sdk.dir='+str(sdk)+'\ncmake.dir='+str(cmake)+'\n')
        # An init script supplies verified tools without changing generated or dependency source.
        init = folder/'tools.gradle'
        # RNGP's default bundle inputs cover only js/jsx/ts/tsx below the app
        # root. This app also imports mjs/cjs and reviewed workspace sources.
        # Bind the same source inventory guarded before/after this local build.
        bundle_source_hash = hashlib.sha256(json.dumps(
            source_inputs(), sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        receipt['bundle_source_inventory_sha256'] = bundle_source_hash
        init.write_text('gradle.beforeProject { p ->\n'
            '  p.ext.set("ndkPath", '+json.dumps(str(ndk))+')\n'
            '  p.ext.set("ndkVersion", "27.1.12297006")\n'
            '  p.ext.set("compileSdkVersion", 36)\n'
            '  p.ext.set("buildToolsVersion", "36.0.0")\n'
            '  ["com.android.application", "com.android.library"].each { id ->\n'
            '    p.pluginManager.withPlugin(id) {\n'
            '      def android = p.extensions.getByName("android")\n'
            '      android.ndkPath = '+json.dumps(str(ndk))+'\n'
            '      android.ndkVersion = "27.1.12297006"\n'
            '      android.buildToolsVersion = "36.0.0"\n'
            '      p.extensions.getByName("androidComponents").finalizeDsl { dsl ->\n'
            '        dsl.defaultConfig.ndk.abiFilters.clear()\n'
            '        dsl.defaultConfig.ndk.abiFilters.add('+json.dumps(args.abi)+')\n'
            '        dsl.defaultConfig.externalNativeBuild.cmake.abiFilters.clear()\n'
            '        dsl.defaultConfig.externalNativeBuild.cmake.abiFilters.add('+json.dumps(args.abi)+')\n'
            '        println("WALKTHU_BUILD_ABI ${p.path} ndk=${dsl.defaultConfig.ndk.abiFilters} cmake=${dsl.defaultConfig.externalNativeBuild.cmake.abiFilters}")\n'
            '      }\n'
            '    }\n'
            '  }\n}\n'
            # Expo Updates declares only path/boolean task inputs. A cached
            # fingerprint can otherwise survive changed local native modules.
            # Refresh its normal SDK action, without patching that dependency
            # or invalidating unrelated Kotlin/CMake tasks.
            'gradle.projectsEvaluated {\n'
            '  if (gradle.rootProject.projectDir.canonicalFile != new File('+json.dumps(str(android))+').canonicalFile) return\n'
            '  def app = gradle.rootProject.findProject(":app")\n'
            '  def updates = app?.tasks?.findByName("createReleaseUpdatesResources")\n'
            '  if (updates == null) throw new GradleException("Required indoor Updates resource task missing")\n'
            '  updates.outputs.upToDateWhen { false }\n'
            '  updates.doFirst { println("WALKTHU_REFRESH_UPDATE_RESOURCES createReleaseUpdatesResources") }\n'
            '  def bundle = app.tasks.findByName("createBundleReleaseJsAndAssets")\n'
            '  if (bundle == null) throw new GradleException("Required indoor release bundle task missing")\n'
            '  bundle.inputs.property("walkthuVerifiedSourceInventorySha256", '+json.dumps(bundle_source_hash)+')\n'
            '}\n')
        receipt['tools'] = {str(p): digest(p) for p in [gradle, jdk/'bin/java',
            ndk/'source.properties', ndk/'toolchains/llvm/prebuilt/linux-x86_64/bin/clang',
            cmake/'bin/cmake', ninja, Path('/etc/ssl/certs/java/cacerts'),
            sdk/'build-tools/36.0.0/source.properties', sdk/'build-tools/36.0.0/aapt2',
            sdk/'build-tools/36.0.0/lib/d8.jar', sdk/'build-tools/36.0.0/lib/apksigner.jar',
            sdk/'build-tools/36.0.0/zipalign', sdk/'platforms/android-36/android.jar']}
        proxy = Transport(limit=1073741824)
        port = proxy.start()
        env = dict(os.environ, JAVA_HOME=str(jdk), ANDROID_HOME=str(sdk), ANDROID_SDK_ROOT=str(sdk),
                   GRADLE_USER_HOME=str(gradle_home),
                   GRADLE_RO_DEP_CACHE='/workspace/scratch/walkthu-android-stage-b/gradle-home/caches',
                   CMAKE_VERSION='3.31.6', WALKTHU_INDOOR_ANDROID_BUILD='1', CI='1',
                   WALKTHU_INDOOR_SELF_TEST='1' if args.self_test else '0',
                   EXPO_NO_TELEMETRY='1', CMAKE_BUILD_PARALLEL_LEVEL='1',
                   PATH=str(ninja.parent)+':'+os.environ['PATH'])
        env['JAVA_TOOL_OPTIONS'] = ('-Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts '
            '-Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort='+str(port)+
            ' -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort='+str(port)+' -Dhttp.nonProxyHosts=localhost|127.*')
        command = [str(gradle), '--project-dir', str(android), '--no-daemon', '--max-workers=1',
                   '--console=plain', '--info', '--init-script', str(init),
                   '-PreactNativeArchitectures='+args.abi,
                   '-Pandroid.builder.sdkDownload=false',
                   ':app:assembleRelease' if action != 'help' else 'help']
        if action == 'planRelease':
            command.append('--dry-run')
        receipt['command'] = command
        receipt['source_before'] = source_inputs()
        save()
        with (folder/'gradle.log').open('wb') as log:
            child = subprocess.Popen(command, cwd=REPO, env=env, stdout=log,
                                     stderr=subprocess.STDOUT, start_new_session=True)
            receipt['exit_code'] = watch_build(child, cap-15-(time.monotonic()-started), owned)
        receipt['status'] = 'passed' if receipt['exit_code'] == 0 else 'failed'
        if action != 'help' and receipt['exit_code'] == 0:
            native_abis = task_abis((folder/'gradle.log').read_text(errors='replace'))
            receipt['native_task_abis'] = native_abis
            if native_abis != [args.abi]:
                raise ValueError('Native task ABI graph differs from the requested ABI')
        if action == 'assembleRelease' and receipt['exit_code'] == 0:
            apk = android/'app/build/outputs/apk/release/app-release.apk'
            receipt['apk'] = {'path': str(apk), 'bytes': apk.stat().st_size, 'sha256': digest(apk)}
            marker = 'WALKTHU_REFRESH_UPDATE_RESOURCES createReleaseUpdatesResources'
            log_lines = (folder/'gradle.log').read_text(errors='replace').splitlines()
            markers = sum(line.strip() == marker for line in log_lines)
            resource = android/'app/build/generated/assets/createReleaseUpdatesResources/fingerprint'
            resource_bytes = resource.read_bytes()
            if not re.fullmatch(rb'[0-9a-f]{40}|[0-9a-f]{64}', resource_bytes):
                raise ValueError('Regenerated Updates fingerprint is not an exact hash')
            with zipfile.ZipFile(apk) as archive:
                packaged_fingerprint = archive.read('assets/fingerprint')
            receipt['updates_fingerprint'] = {
                'actual_refresh_markers': markers,
                'generated_path': str(resource),
                'generated_sha256': hashlib.sha256(resource_bytes).hexdigest(),
                'generated_value': resource_bytes.decode('ascii'),
                'packaged_matches_generated': packaged_fingerprint == resource_bytes}
            if markers != 1 or packaged_fingerprint != resource_bytes:
                raise ValueError('APK fingerprint does not match one actual SDK resource regeneration')
    except BaseException as error:
        receipt.update(status='failed', reason=type(error).__name__+': '+str(error)[:400])
    finally:
        if child is not None:
            try:
                receipt['cleanup'] = cleanup(child, owned)
            except BaseException as error:
                receipt.update(status='failed', cleanup_error=repr(error))
                # A failing discovery/ledger helper must not skip the known group.
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            finally:
                try:
                    receipt['adopted_cleanup'] = cleanup_adopted()
                except BaseException as error:
                    receipt.update(status='failed', adopted_cleanup_error=repr(error))
        if proxy is not None: receipt['transport'] = proxy.close()
        if assets_dir:
            try:
                receipt['assets_after'] = verify_assets(assets_dir)
                receipt['assets_unchanged'] = receipt.get('assets_before') == receipt['assets_after']
            except Exception as error:
                receipt['assets_unchanged'] = False
                receipt['asset_verification_error'] = str(error)[:200]
            if not receipt['assets_unchanged']: receipt['status'] = 'failed'
        if original_flow_dir:
            try:
                receipt['original_flow_assets_after'] = verify_directory(original_flow_dir, original_flow_pin)
                receipt['original_flow_assets_unchanged'] = (
                    receipt.get('original_flow_assets_before') == receipt['original_flow_assets_after'] and
                    source_pin() == original_flow_pin)
            except Exception as error:
                receipt['original_flow_assets_unchanged'] = False
                receipt['original_flow_verification_error'] = str(error)[:200]
            if not receipt['original_flow_assets_unchanged']: receipt['status'] = 'failed'
        if generic_flow_dir:
            try:
                receipt['generic_flow_assets_after'] = verify_generic_directory(generic_flow_dir, generic_flow_pin)
                receipt['generic_flow_assets_unchanged'] = (
                    receipt.get('generic_flow_assets_before') == receipt['generic_flow_assets_after'] and
                    generic_source_pin() == generic_flow_pin)
            except Exception as error:
                receipt['generic_flow_assets_unchanged'] = False
                receipt['generic_flow_verification_error'] = str(error)[:200]
            if not receipt['generic_flow_assets_unchanged']: receipt['status'] = 'failed'
        receipt['generic_flow_verifier_unchanged'] = receipt['generic_flow_verifier_sha256'] == digest(HERE/'generic_flow_assets.py')
        if not receipt['generic_flow_verifier_unchanged']: receipt['status'] = 'failed'
        receipt['runner_unchanged'] = receipt['runner_sha256'] == digest(Path(__file__).resolve())
        receipt['asset_verifier_unchanged'] = receipt['asset_verifier_sha256'] == digest(HERE/'apk_assets.py')
        receipt['process_helper_unchanged'] = receipt['process_helper_sha256'] == digest(HERE/'build_processes.py')
        if not receipt['runner_unchanged']: receipt['status'] = 'failed'
        if not receipt['asset_verifier_unchanged']: receipt['status'] = 'failed'
        receipt['original_flow_verifier_unchanged'] = receipt['original_flow_verifier_sha256'] == digest(HERE/'original_flow_assets.py')
        if not receipt['original_flow_verifier_unchanged']: receipt['status'] = 'failed'
        if not receipt['process_helper_unchanged']: receipt['status'] = 'failed'
        receipt['source_unchanged'] = receipt.get('source_before') == source_inputs()
        if not receipt['source_unchanged']: receipt['status'] = 'failed'
        if receipt.get('cleanup', {}).get('active_owned_processes_after_cleanup', 0): receipt['status'] = 'failed'
        if receipt.get('adopted_cleanup', {}).get('remaining_owned_children', []): receipt['status'] = 'failed'
        if receipt.get('transport', {}).get('budget_exhausted'): receipt['status'] = 'failed'
        receipt['wall_s'] = time.monotonic()-started
        if receipt['wall_s'] > cap: receipt['status'] = 'failed'
        save()
    print(json.dumps({'receipt': str(folder/'receipt.json'), 'status': receipt['status']}))
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    def interrupted(_signum, _frame):
        raise KeyboardInterrupt('local build interrupted; owned cleanup required')
    signal.signal(signal.SIGTERM, interrupted)
    raise SystemExit(main())
