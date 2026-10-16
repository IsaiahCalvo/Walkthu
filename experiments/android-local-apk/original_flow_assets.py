"""MIT. Independently pin the optional Original Flow APK namespace."""
import hashlib
import json
from pathlib import Path
import re

PREFIX = 'walkthu-original-flow-assets'
PROTOCOL = 'walkthu-original-flow-native-worker-assets/v1'
FILES = frozenset({'native-worker.js', 'native-host.js', 'frontend.wasm',
                   'backend.wasm', 'config.json', 'native-worker.html',
                   'LICENSES.txt', 'THIRD-PARTY-NOTICES.txt'})
MAX_FILE_BYTES = 16 * 1024 * 1024
GRADLE = Path(__file__).resolve().parents[2] / 'apps/mobile/modules/walkthu-vio-assets/android/build.gradle'


def source_pin(path=GRADLE):
    # Authority comes from reviewed native-fingerprint source, never from the
    # external directory or APK that this inspector is being asked to check.
    matches = re.findall(r"^def expectedOriginalFlowManifestSha256 = '([0-9a-f]{64})'$",
                         Path(path).read_text(), re.MULTILINE)
    if len(matches) != 1:
        raise ValueError('Missing or ambiguous Original Flow source pin')
    return matches[0]


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate Original Flow manifest key')
        result[key] = value
    return result


def _verify(read, size, expected_sha256):
    if not re.fullmatch('[0-9a-f]{64}', expected_sha256):
        raise ValueError('Invalid Original Flow authority')
    if not 0 < size('manifest.json') <= 65536:
        raise ValueError('Original Flow manifest size')
    manifest_bytes = read('manifest.json')
    if hashlib.sha256(manifest_bytes).hexdigest() != expected_sha256:
        raise ValueError('Original Flow manifest differs from reviewed source pin')
    manifest = json.loads(manifest_bytes, object_pairs_hook=_unique)
    if (not isinstance(manifest, dict) or manifest.get('protocol') != PROTOCOL or
            not isinstance(manifest.get('files'), dict) or set(manifest['files']) != FILES):
        raise ValueError('Original Flow manifest protocol or file set')
    files = {}
    for name in sorted(FILES):
        expected = manifest['files'][name]
        if (not isinstance(expected, dict) or type(expected.get('bytes')) is not int or
                not 0 < expected['bytes'] <= MAX_FILE_BYTES or
                not isinstance(expected.get('sha256'), str) or
                not re.fullmatch('[0-9a-f]{64}', expected['sha256'])):
            raise ValueError('Original Flow file contract: ' + name)
        if size(name) != expected['bytes']:
            raise ValueError('Original Flow file size: ' + name)
        data = read(name)
        actual = hashlib.sha256(data).hexdigest()
        if actual != expected['sha256']:
            raise ValueError('Original Flow file digest: ' + name)
        files[name] = {'bytes': len(data), 'sha256': actual}
    return {'protocol': PROTOCOL, 'manifest_sha256': expected_sha256,
            'files': files, 'total_asset_bytes': sum(x['bytes'] for x in files.values()),
            'runtime_execution': 'unknown'}


def verify_directory(directory, expected_sha256):
    root = Path(directory)
    if not root.is_absolute() or root.is_symlink() or not root.is_dir():
        raise ValueError('Original Flow assets require an absolute external directory')
    paths = list(root.rglob('*'))
    wanted = {PREFIX + '/' + name for name in FILES | {'manifest.json'}}
    if (any(p.is_symlink() for p in paths) or
            {p.relative_to(root).as_posix() for p in paths if p.is_file()} != wanted or
            {p.relative_to(root).as_posix() for p in paths if p.is_dir()} != {PREFIX}):
        raise ValueError('Unexpected or missing Original Flow external asset')
    folder = root / PREFIX
    return _verify(lambda name: (folder / name).read_bytes(),
                   lambda name: (folder / name).stat().st_size, expected_sha256)


def verify_archive(archive, expected_sha256=None):
    prefix = 'assets/' + PREFIX + '/'
    actual = {name for name in archive.namelist() if name.startswith(prefix) and not name.endswith('/')}
    if expected_sha256 is None:
        if actual:
            raise ValueError('Unrequested Original Flow APK namespace')
        return {'present': False, 'runtime_execution': 'unknown'}
    if actual != {prefix + name for name in FILES | {'manifest.json'}}:
        raise ValueError('Unexpected or missing Original Flow packaged asset')
    result = _verify(lambda name: archive.read(prefix + name),
                     lambda name: archive.getinfo(prefix + name).file_size, expected_sha256)
    return dict(result, present=True)
