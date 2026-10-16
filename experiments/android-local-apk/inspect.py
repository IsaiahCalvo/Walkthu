#!/usr/bin/env python3
"""MIT. Inspect a built APK without installing it or extracting executable inputs."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import zipfile

from apk_assets import ASSETS, MANIFEST_SHA256
from original_flow_assets import source_pin, verify_archive
from generic_flow_assets import source_pin as generic_source_pin, verify_archive as verify_generic_archive

SDK = Path('/workspace/scratch/android-local-apk-delivery/sdk/build-tools/36.0.0')
JAVA = Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1/bin/java')
PACKAGE = 'com.kalvoe.walkthu.indoor'
UPDATE_URL = 'https://walkthu-phone-lab.vercel.app/native-android/manifest.json'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def embedded_config(archive, require_self_test=False):
    """Inspect the packaged Constants input, not the source app.config.ts.

    Expo Constants reads assets/app.config. Updates resolves the Android
    file:fingerprint resource from assets/fingerprint. Neither is attestation
    that the JS entry actually ran; the guest must establish that separately.
    """
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate embedded configuration key')
            result[key] = value
        return result

    info = archive.getinfo('assets/app.config')
    if not 0 < info.file_size <= 1024 * 1024:
        raise ValueError('Embedded app.config size')
    data = archive.read(info)
    config = json.loads(data, object_pairs_hook=unique)
    if not isinstance(config, dict):
        raise ValueError('Embedded app.config must be an object')
    android, extra, updates = (config.get(key) for key in ('android', 'extra', 'updates'))
    if not all(isinstance(value, dict) for value in (android, extra, updates)):
        raise ValueError('Missing embedded Android/extra/update configuration')
    if android.get('package') != PACKAGE or extra.get('walkthuIndoorAndroidBuild') is not True:
        raise ValueError('Embedded configuration does not select isolated indoor app')
    self_test = extra.get('walkthuIndoorSelfTest')
    if type(self_test) is not bool or (require_self_test and not self_test):
        raise ValueError('Embedded self-test gate is missing, malformed or disabled')
    if (updates.get('url') != UPDATE_URL or updates.get('enabled') is not True or
            config.get('runtimeVersion') != {'policy': 'fingerprint'}):
        raise ValueError('Embedded update URL/runtime policy differs')
    fingerprint_info = archive.getinfo('assets/fingerprint')
    if not 0 < fingerprint_info.file_size <= 256:
        raise ValueError('Embedded fingerprint size')
    fingerprint = archive.read(fingerprint_info)
    # Updates reads the file verbatim; accepting stripped whitespace would
    # silently report a different runtime string from the native loader.
    runtime = fingerprint.decode('ascii')
    if not re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}', runtime):
        raise ValueError('Embedded fingerprint is not an exact hash runtime')
    return {'app_config_bytes': len(data), 'app_config_sha256': sha(data),
            'package': PACKAGE, 'android_variant_gate': True, 'self_test_gate': self_test,
            'runtime_policy': 'fingerprint', 'packaged_fingerprint': runtime,
            'fingerprint_sha256': sha(fingerprint), 'update_url': UPDATE_URL,
            'js_entry_execution': 'unknown', 'update_compatibility': 'not-executed'}


def inspect(apk, abi, require_self_test=False, require_original_flow=False, require_generic_flow=False):
    started = time.monotonic()
    result = {'schema': 'walkthu-local-apk-inspection-v1', 'device_execution': False,
              'apk_bytes': apk.stat().st_size, 'apk_sha256': sha(apk.read_bytes()),
              'source_sha256': sha(Path(__file__).read_bytes()), 'expected_abi': abi,
              'expected_manifest_sha256': MANIFEST_SHA256, 'passed': False}
    original_flow_pin = source_pin() if require_original_flow else None
    helper = Path(__file__).with_name('original_flow_assets.py')
    result['original_flow_verifier_sha256'] = sha(helper.read_bytes())
    result['expected_original_flow_manifest_sha256'] = original_flow_pin
    generic_flow_pin = generic_source_pin() if require_generic_flow else None
    generic_helper = Path(__file__).with_name('generic_flow_assets.py')
    result['generic_flow_verifier_sha256'] = sha(generic_helper.read_bytes())
    result['expected_generic_flow_manifest_sha256'] = generic_flow_pin
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names):
            raise ValueError('Duplicate APK ZIP entries')
        result['original_flow_assets'] = verify_archive(archive, original_flow_pin)
        result['generic_flow_assets'] = verify_generic_archive(archive, generic_flow_pin)
        prefix = 'assets/walkthu-vio-assets/'
        wanted = {prefix + name for name in ASSETS | {'manifest.json'}}
        actual = {name for name in names if name.startswith(prefix) and not name.endswith('/')}
        if actual != wanted:
            raise ValueError('Unexpected or missing packaged VIO asset')
        manifest_bytes = archive.read(prefix + 'manifest.json')
        if sha(manifest_bytes) != MANIFEST_SHA256:
            raise ValueError('Packaged VIO manifest differs from current source pin')
        manifest = json.loads(manifest_bytes)
        if manifest['protocol'] != 'walkthu-vio-assets/v1' or set(manifest['files']) != ASSETS:
            raise ValueError('Packaged manifest contract')
        files = {}
        for name in sorted(ASSETS):
            data = archive.read(prefix + name)  # ZIP CRC is verified by read.
            observed = {'bytes': len(data), 'sha256': sha(data)}
            expected = manifest['files'][name]
            # The pinned manifest also carries MIME metadata. Compare the
            # measured byte identity, without treating that extra field as bytes.
            if observed != {'bytes': expected['bytes'], 'sha256': expected['sha256']}:
                raise ValueError('Packaged asset differs: ' + name)
            files[name] = observed
        result['packaged_assets'] = files
        abis = sorted({name.split('/')[1] for name in names if name.startswith('lib/') and name.endswith('.so')})
        result['packaged_native_abis'] = abis
        if abis != [abi]:
            raise ValueError('APK native ABI differs from requested sole ABI')
        native_headers = {}
        for name in names:
            if not (name.startswith('lib/') and name.endswith('.so')):
                continue
            with archive.open(name) as stream:
                header = stream.read(20)
            machine = int.from_bytes(header[18:20], 'little')
            if (len(header) != 20 or header[:7] != b'\x7fELF\x02\x01\x01' or
                    machine != {'x86_64': 62, 'arm64-v8a': 183}[abi]):
                raise ValueError('Packaged ELF header differs from requested ABI: ' + name)
            native_headers[name] = {'elf_class': 64, 'byte_order': 'little', 'machine': machine}
        result['packaged_native_headers'] = native_headers
        result['embedded_configuration'] = embedded_config(archive, require_self_test)
        # Record update metadata bytes/hashes; no update server or credentials used.
        metadata = {}
        for name in names:
            if name.startswith('assets/') and ('manifest' in name.lower() or 'fingerprint' in name.lower()):
                info = archive.getinfo(name)
                if info.file_size <= 1024 * 1024:
                    data = archive.read(name)
                    metadata[name] = {'bytes': len(data), 'sha256': sha(data)}
        result['embedded_metadata'] = metadata
    tools = [([str(SDK / 'aapt2'), 'dump', 'badging', str(apk)], 'badging'),
             ([str(JAVA), '-jar', str(SDK / 'lib/apksigner.jar'), 'verify', '--verbose', '--print-certs', str(apk)], 'signature')]
    result['tools'] = {}
    for command, key in tools:
        remaining = 120 - (time.monotonic() - started)
        if remaining <= 0:
            raise TimeoutError('APK inspection whole cap120s')
        run = subprocess.run(command, capture_output=True, text=True, timeout=min(30, remaining))
        if len(run.stdout) + len(run.stderr) > 1024 * 1024:
            raise ValueError('Unexpected inspection output size')
        if run.returncode != 0:
            raise RuntimeError(f'{key} failed: {run.stderr[:1000]}')
        result['tools'][key] = {'exit_code': run.returncode, 'stdout': run.stdout, 'stderr': run.stderr,
                                'executable_sha256': sha(Path(command[0]).read_bytes())}
        if key == 'signature':
            result['tools'][key]['apksigner_jar_sha256'] = sha((SDK / 'lib/apksigner.jar').read_bytes())
    badging = result['tools']['badging']['stdout']
    match = re.search(r"^package: name='([^']+)'", badging, re.MULTILINE)
    if not match or match.group(1) != PACKAGE:
        raise ValueError('APK is not the isolated indoor application')
    result['package'] = match.group(1)
    result['development_signing_only'] = 'Android Debug' in result['tools']['signature']['stdout']
    result['apk_unchanged'] = apk.stat().st_size == result['apk_bytes'] and sha(apk.read_bytes()) == result['apk_sha256']
    if not result['apk_unchanged']:
        raise ValueError('APK changed during inspection')
    if (sha(helper.read_bytes()) != result['original_flow_verifier_sha256'] or
            (require_original_flow and source_pin() != original_flow_pin)):
        raise ValueError('Original Flow inspection authority changed')
    if (sha(generic_helper.read_bytes()) != result['generic_flow_verifier_sha256'] or
            (require_generic_flow and generic_source_pin() != generic_flow_pin)):
        raise ValueError('Generic Flow inspection authority changed')
    result['elapsed_s'] = time.monotonic() - started
    result['passed'] = result['elapsed_s'] <= 120
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--abi', choices=['arm64-v8a', 'x86_64'], required=True)
    parser.add_argument('--require-self-test', action='store_true',
                        help='Require actual packaged Constants config to select the isolated self-test entry.')
    parser.add_argument('--require-original-flow', action='store_true',
                        help='Require the distinct optional asset namespace at the current reviewed native source pin.')
    parser.add_argument('--require-generic-flow', action='store_true',
                        help='Require the separate current-model namespace at its reviewed native source pin.')
    args = parser.parse_args()
    if args.output.exists():
        raise SystemExit('Preserve earlier inspection; select a fresh output')
    try:
        result = inspect(args.apk.resolve(strict=True), args.abi, args.require_self_test, args.require_original_flow, args.require_generic_flow)
    except Exception as error:
        result = {'passed': False, 'device_execution': False, 'failure': repr(error)}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x') as stream:
        json.dump(result, stream, indent=2)
        stream.write('\n')
    print(json.dumps({'passed': result['passed'], 'output': str(args.output)}))
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
