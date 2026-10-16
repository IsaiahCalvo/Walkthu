"""Acquire one predeclared CC BY4 BROAD pilot, never a whole dataset."""
import argparse
import hashlib
import json
from pathlib import Path
import urllib.request

COMMIT = '7e2f8189bb4a3ac91eae32c69b6bc87f08a6e2ad'
MEMBER = 'data_hdf5/01_undisturbed_slow_rotation_A.hdf5'
EXPECTED_SIZE = 4_255_783
EXPECTED_BLOB_SHA1 = '88733d048421c890d799c711f320e56c2677d71c'
ROOT = Path(__file__).resolve().parent
PROTOCOLS = {'protocol.md': '6d3c0bcd614e8e0e4a251dd991af7701c617cd011ba40b0068ac45b7717f4a31',
             'provided-grid-protocol.md': '22b270b2182f06e9aab23465eac42cc3b233c3905a2afdcbbaa92eadf603c8b2'}
RIGHTS = {'README.md': 'a7e191b4016a7ba1c035ecc2a8dcf53562c294ef7c30e397938e752f94c12e68',
          'LICENSE': '9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_protocols():
    if any(digest((ROOT/name).read_bytes()) != sha for name,sha in PROTOCOLS.items()):
        raise RuntimeError('pre-data source/scoring protocol changed')


def fetch(url, cap):
    request = urllib.request.Request(url, headers={'User-Agent': 'Walkthu free source audit'})
    with urllib.request.urlopen(request, timeout=45) as response:
        data = response.read(cap+1)
        status, final_url = response.status, response.url
    if status != 200 or len(data)>cap:
        raise RuntimeError('source response status/byte cap failed')
    return data, {'url': url, 'final_url': final_url, 'http_status': status,
                  'bytes': len(data), 'sha256': digest(data)}


def acquire(cache):
    check_protocols()
    cache = Path(cache).resolve()
    repo = ROOT.parents[1]
    if cache == repo or repo in cache.parents:
        raise ValueError('raw data cache must be outside Git worktree')
    cache.mkdir(parents=True, exist_ok=True)
    sources = {}
    base = f'https://raw.githubusercontent.com/dlaidig/broad/{COMMIT}/'
    for name,sha in RIGHTS.items():
        data, metadata = fetch(base+name, 2_000_000)
        if digest(data)!=sha:
            raise RuntimeError('pinned author rights notice differs; stop acquisition')
        (cache/name).write_bytes(data); sources[name] = metadata
    if 'BROAD dataset is available under the terms of the Creative Commons BY 4.0' not in (cache/'README.md').read_text():
        raise RuntimeError('explicit DATA grant missing')
    target = cache/Path(MEMBER).name
    if target.exists():
        if target.stat().st_size != EXPECTED_SIZE:
            raise RuntimeError('cached sensor file size mismatch')
        data = target.read_bytes()
        metadata = {'url': base+MEMBER, 'cache_reused': True, 'bytes': len(data), 'sha256': digest(data)}
    else:
        data, metadata = fetch(base+MEMBER, min(EXPECTED_SIZE,250_000_000))
    blob = hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
    if len(data)!=EXPECTED_SIZE or blob!=EXPECTED_BLOB_SHA1 or data[:8]!=b'\x89HDF\r\n\x1a\n':
        raise RuntimeError('author file size/blob/HDF5 signature mismatch')
    target.write_bytes(data)
    check_protocols()
    sources[MEMBER] = {**metadata, 'publisher_git_blob_sha1': blob,
                       'publisher_blob_verified': True, 'observed_sha256_not_publisher_sha256': digest(data)}
    manifest = {'author_repo': 'dlaidig/broad', 'commit': COMMIT,
                'data_license': 'CC-BY-4.0', 'license_scope': 'explicit dataset grant',
                'selected_by': 'lexicographic_first_recording_unqualified_pilot_no_official_test_split',
                'new_sensor_bytes_cap':250_000_000, 'selected_sensor_bytes':len(data),
                'strict_native_calibration_eligibility': 'unknown_not_qualified',
                'provided_grid_only':True, 'protocol_sha256': PROTOCOLS, 'sources':sources}
    (cache/'acquisition.json').write_text(json.dumps(manifest,indent=2)+'\n')
    return manifest


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path,required=True)
    args=parser.parse_args()
    result=acquire(args.cache)
    print(json.dumps({'selected_sensor_bytes':result['selected_sensor_bytes'],
                      'file_sha256':result['sources'][MEMBER]['sha256'],
                      'publisher_blob_verified':True,'strict_qualified':False}))
