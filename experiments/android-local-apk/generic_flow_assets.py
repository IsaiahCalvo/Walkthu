"""MIT. Inspect the separate current-model namespace against native source authority."""
import hashlib
import json
from pathlib import Path
import re
import stat

PREFIX = 'walkthu-generic-flow-assets'
PROTOCOL = 'walkthu-generic-original-flow-native-worker-assets/v1'
MIMES = {'native-worker.html': 'text/html; charset=utf-8',
         'native-host.js': 'application/javascript', 'native-worker.js': 'application/javascript',
         'frontend.wasm': 'application/wasm', 'backend.wasm': 'application/wasm',
         'backend-host.js': 'application/javascript', 'config.json': 'application/json',
         'THIRD-PARTY-NOTICES.txt': 'text/plain; charset=utf-8',
         'LICENSES.txt': 'text/plain; charset=utf-8'}
FILES = frozenset(MIMES)
GRADLE = Path(__file__).resolve().parents[2] / 'apps/mobile/modules/walkthu-vio-assets/android/build.gradle'


def source_pin(path=GRADLE):
    matches = re.findall(r"^def expectedGenericFlowManifestSha256 = '([0-9a-f]{64})'$",
                         Path(path).read_text(), re.MULTILINE)
    if len(matches) != 1:
        raise ValueError('Missing or ambiguous Generic Flow source pin')
    return matches[0]


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate Generic Flow manifest key')
        result[key] = value
    return result


def _verify(read, size, authority):
    if not isinstance(authority, str) or not re.fullmatch('[0-9a-f]{64}', authority):
        raise ValueError('Invalid Generic Flow authority')
    if not 0 < size('manifest.json') <= 65536:
        raise ValueError('Generic Flow manifest size')
    raw = read('manifest.json')
    if hashlib.sha256(raw).hexdigest() != authority:
        raise ValueError('Generic Flow manifest differs from reviewed source pin')
    manifest = json.loads(raw, object_pairs_hook=_unique)
    if (not isinstance(manifest, dict) or set(manifest) != {'protocol', 'files'} or
            manifest['protocol'] != PROTOCOL or not isinstance(manifest['files'], dict) or
            set(manifest['files']) != FILES):
        raise ValueError('Generic Flow manifest protocol or file set')
    files, total = {}, 0
    for name, mime in MIMES.items():
        meta = manifest['files'][name]
        cap = 6 * 1024**2 if name.endswith('.wasm') else 2 * 1024**2 if name == 'LICENSES.txt' else 1024**2
        if (not isinstance(meta, dict) or set(meta) != {'bytes', 'sha256', 'mime'} or
                type(meta['bytes']) is not int or not 0 < meta['bytes'] <= cap or
                meta['mime'] != mime or not isinstance(meta['sha256'], str) or
                not re.fullmatch('[0-9a-f]{64}', meta['sha256'])):
            raise ValueError('Generic Flow file contract: ' + name)
        total += meta['bytes']
        if total > 16 * 1024**2:
            raise ValueError('Generic Flow aggregate size')
        if size(name) != meta['bytes']:
            raise ValueError('Generic Flow file size: ' + name)
        data = read(name)
        if hashlib.sha256(data).hexdigest() != meta['sha256']:
            raise ValueError('Generic Flow file digest: ' + name)
        if name.endswith('.wasm') and data[:8] != b'\x00asm\x01\x00\x00\x00':
            raise ValueError('Generic Flow WASM header: ' + name)
        files[name] = dict(meta)
    return {'protocol': PROTOCOL, 'manifest_sha256': authority, 'files': files,
            'total_asset_bytes': total, 'runtime_execution': 'unknown',
            'physical_accuracy': 'unknown'}


def verify_directory(directory, authority):
    root = Path(directory)
    if not root.is_absolute() or root.is_symlink() or not root.is_dir():
        raise ValueError('Generic Flow assets require an absolute external directory')
    paths = list(root.rglob('*'))
    if (any(p.is_symlink() or not (p.is_file() or p.is_dir()) for p in paths) or
            {p.relative_to(root).as_posix() for p in paths if p.is_file()} !=
            {PREFIX + '/' + name for name in FILES | {'manifest.json'}} or
            {p.relative_to(root).as_posix() for p in paths if p.is_dir()} != {PREFIX}):
        raise ValueError('Unexpected or missing Generic Flow external asset')
    folder = root / PREFIX
    return _verify(lambda name: (folder / name).read_bytes(),
                   lambda name: (folder / name).stat().st_size, authority)


def verify_archive(archive, authority=None):
    prefix = 'assets/' + PREFIX + '/'
    entries = [entry for entry in archive.infolist() if entry.filename.startswith(prefix)]
    if authority is None:
        if entries:
            raise ValueError('Unrequested Generic Flow APK namespace')
        return {'present': False, 'runtime_execution': 'unknown', 'physical_accuracy': 'unknown'}
    names = [entry.filename for entry in entries if not entry.is_dir()]
    if (len(names) != len(set(names)) or set(names) !=
            {prefix + name for name in FILES | {'manifest.json'}} or
            any(entry.is_dir() or stat.S_ISLNK(entry.external_attr >> 16) for entry in entries)):
        raise ValueError('Unexpected, duplicate or missing Generic Flow packaged asset')
    result = _verify(lambda name: archive.read(prefix + name),
                     lambda name: archive.getinfo(prefix + name).file_size, authority)
    return dict(result, present=True)
