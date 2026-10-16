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

SDK = Path('/workspace/scratch/android-local-apk-delivery/sdk/build-tools/36.0.0')
JAVA = Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1/bin/java')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def inspect(apk, abi):
    started = time.monotonic()
    result = {'schema': 'walkthu-local-apk-inspection-v1', 'device_execution': False,
              'apk_bytes': apk.stat().st_size, 'apk_sha256': sha(apk.read_bytes()),
              'source_sha256': sha(Path(__file__).read_bytes()), 'expected_abi': abi,
              'expected_manifest_sha256': MANIFEST_SHA256, 'passed': False}
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names):
            raise ValueError('Duplicate APK ZIP entries')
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
            if observed != manifest['files'][name]:
                raise ValueError('Packaged asset differs: ' + name)
            files[name] = observed
        result['packaged_assets'] = files
        abis = sorted({name.split('/')[1] for name in names if name.startswith('lib/') and name.endswith('.so')})
        result['packaged_native_abis'] = abis
        if abis != [abi]:
            raise ValueError('APK native ABI differs from requested sole ABI')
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
    if not match or match.group(1) != 'com.kalvoe.walkthu.indoor':
        raise ValueError('APK is not the isolated indoor application')
    result['package'] = match.group(1)
    result['development_signing_only'] = 'Android Debug' in result['tools']['signature']['stdout']
    result['apk_unchanged'] = apk.stat().st_size == result['apk_bytes'] and sha(apk.read_bytes()) == result['apk_sha256']
    if not result['apk_unchanged']:
        raise ValueError('APK changed during inspection')
    result['elapsed_s'] = time.monotonic() - started
    result['passed'] = result['elapsed_s'] <= 120
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--abi', choices=['arm64-v8a', 'x86_64'], required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise SystemExit('Preserve earlier inspection; select a fresh output')
    try:
        result = inspect(args.apk.resolve(strict=True), args.abi)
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
