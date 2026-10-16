"""Verify the complete external APK asset tree before giving it to Gradle."""
import hashlib
import json
from pathlib import Path

ASSETS = frozenset({'native-host.js', 'native-worker.js', 'reactor.wasm', 'config.json',
                    'native-worker.html', 'THIRD-PARTY-NOTICES.txt', 'LICENSES.txt'})
MANIFEST_SHA256 = '985d284352bc98aaf04aec1dc0e8d12b32f424c22faed1d5c28319f98781bc0e'


def verify_assets(directory):
    root = Path(directory)
    if not root.is_absolute() or not root.is_dir() or root.is_symlink():
        raise ValueError('APK assets must be an absolute external directory')
    paths = list(root.rglob('*'))
    expected = {'walkthu-vio-assets/' + name for name in ASSETS | {'manifest.json'}}
    if any(p.is_symlink() for p in paths) or {str(p.relative_to(root)) for p in paths if p.is_file()} != expected:
        raise ValueError('Unexpected or missing APK asset file')
    if {str(p.relative_to(root)) for p in paths if p.is_dir()} != {'walkthu-vio-assets'}:
        raise ValueError('Unexpected APK asset directory')
    folder = root / 'walkthu-vio-assets'
    manifest_bytes = (folder / 'manifest.json').read_bytes()
    if hashlib.sha256(manifest_bytes).hexdigest() != MANIFEST_SHA256:
        raise ValueError('APK asset manifest differs from the reviewed bundle')
    manifest = json.loads(manifest_bytes)
    if manifest['protocol'] != 'walkthu-vio-assets/v1' or set(manifest['files']) != ASSETS:
        raise ValueError('APK asset manifest protocol or file set')
    files = {}
    for name in sorted(ASSETS):
        expected_file = manifest['files'][name]
        path = folder / name
        if path.stat().st_size != expected_file['bytes']:
            raise ValueError('APK asset byte count: ' + name)
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != expected_file['sha256']:
            raise ValueError('APK asset digest: ' + name)
        files[name] = {'bytes': path.stat().st_size, 'sha256': actual}
    return {'manifest_sha256': MANIFEST_SHA256, 'files': files,
            'total_asset_bytes': sum(value['bytes'] for value in files.values())}
