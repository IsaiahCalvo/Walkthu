"""Hash-pinned, bounded acquisition of original upstream text into an external cache."""
import argparse
import hashlib
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
CAP = 2 * 1024 * 1024


def sha(data):
    return hashlib.sha256(data).hexdigest()


def validate_body(row, data):
    if len(data) != row['bytes']:
        raise ValueError('Pinned source size mismatch: ' + row['path'])
    blob = b'blob ' + str(len(data)).encode() + b'\0' + data
    if hashlib.sha1(blob).hexdigest() != row['git_blob_sha1']:
        raise ValueError('Pinned Git blob mismatch: ' + row['path'])
    return sha(data)


def safe_path(root, name):
    p = Path(name)
    if p.is_absolute() or '..' in p.parts or not p.parts:
        raise ValueError('Unsafe source path')
    target = root / p
    if target.is_symlink() or root not in target.resolve().parents:
        raise ValueError('Source path escape')
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--external', required=True, type=Path)
    args = parser.parse_args()
    root = args.external.resolve()
    repo = HERE.parents[1]
    if root == repo or repo in root.parents:
        raise ValueError('External source cache required')
    root.mkdir(parents=True, exist_ok=True)
    receipt = root / 'source-acquisition.json'
    if receipt.exists():
        raise ValueError('Preserve prior attempt; explicit reviewed resumption required')
    pins = json.loads((HERE / 'source-allowlist.json').read_text())
    assert len(pins['files']) == 125 and sum(r['bytes'] for r in pins['files']) == 1352433
    start = time.monotonic()
    result = {'status': 'pending', 'protocol_sha256': sha((HERE/'protocol.md').read_bytes()),
              'source_allowlist_sha256': sha((HERE/'source-allowlist.json').read_bytes()),
              'revision': pins['revision'], 'transfer_bytes': 0, 'files': [], 'attempts': []}
    def save():
        p = receipt.with_suffix('.tmp')
        p.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
        p.replace(receipt)
    save()
    try:
        owned = root/'source'
        for row in pins['files']:
            target = safe_path(owned, row['path'])
            cache = Path('/workspace/scratch/online-calibration-sources/openvins')/row['path']
            if target.exists():
                data = target.read_bytes(); origin = 'existing-verified-owned-cache'
                validate_body(row, data)
            elif cache.is_file():
                data = cache.read_bytes(); origin = 'prior-source-audit-cache'
                validate_body(row, data)
            else:
                origin = 'anonymous-primary-HTTPS'
                for attempt in range(3):
                    remaining = 900-(time.monotonic()-start)
                    if remaining <= 0:
                        raise TimeoutError('Combined source acquisition900s cap')
                    if row['bytes']+1 > CAP-result['transfer_bytes']:
                        raise ValueError('Combined source transfer cap')
                    mark = {'path': row['path'], 'attempt': attempt+1, 'state': 'pending'}
                    result['attempts'].append(mark); save()
                    try:
                        with urllib.request.urlopen(pins['url_prefix']+row['path'], timeout=min(25, remaining)) as response:
                            data = response.read(row['bytes']+1)
                        result['transfer_bytes'] += len(data)
                        digest = validate_body(row, data)
                        mark.update(state='verified', bytes=len(data), sha256=digest)
                        save(); break
                    except (urllib.error.URLError, TimeoutError) as error:
                        mark.update(state='failed', error=type(error).__name__)
                        save()
                        if attempt == 2:
                            raise
            digest = validate_body(row, data)
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                target.write_bytes(data)
            result['files'].append({'path': row['path'], 'bytes': len(data), 'sha256': digest,
                                    'git_blob_sha1': row['git_blob_sha1'], 'origin': origin})
            save()
        result.update(status='verified', body_bytes=sum(r['bytes'] for r in result['files']), wall_s=time.monotonic()-start)
        assert result['body_bytes'] <= CAP and result['transfer_bytes'] <= CAP
        save()
    except BaseException as error:
        result.update(status='failed', failure=type(error).__name__+': '+str(error)[:200], wall_s=time.monotonic()-start)
        save(); raise
    print(json.dumps({k: v for k, v in result.items() if k not in ['files', 'attempts']}))

if __name__ == '__main__':
    main()
