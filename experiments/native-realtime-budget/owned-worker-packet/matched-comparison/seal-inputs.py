# SPDX-License-Identifier: MIT
"""Extract retained authored packet JSON verbatim; never reconstruct missing input.

This is a future executable extraction step, not a numerical/kernel invocation.
Full packets/profiles stay in a fresh external directory. stdout is aggregate only.
"""
from pathlib import Path
import argparse, hashlib, json, sys

PRIOR_SHA = 'a7514728220e61ebeb08c2add1a8d8bb72d955b78e9798733f7f081a3afdc7d8'
CASES = [('diagnostic160-wall', 2), ('tracking240-wall', 1), ('diagnostic160-held450', 1)]
PREFIX = b'{"kind":"actual-precall-worker-input","packet":'
def sha(data): return hashlib.sha256(data).hexdigest()
def read(path, cap):
    assert path.is_file() and path.stat().st_size <= cap, 'missing-or-oversized-sealed-input'
    return path.read_bytes()
def extract(run, prior, out):
    prior_bytes = read(prior, 2 * 1024**2)
    assert sha(prior_bytes) == PRIOR_SHA, 'wrong-original-attempt-plan'
    receipt_bytes = read(run / 'receipt.json', 256 * 1024)
    receipt = json.loads(receipt_bytes)
    assert receipt['plan_sha256'] == PRIOR_SHA and receipt['status'] == 'failed'
    assert receipt['exit_code'] == 1 and receipt['source_unchanged']
    assert not receipt['remaining_owned'] and not receipt['remaining_groups']
    result_bytes = read(run / 'actual/result.json', 256 * 1024)
    result = json.loads(result_bytes)
    assert result['status'] == 'failed' and result['sourceKind'] == 'authored-shared-JS-monotonic-contract-fixture'
    assert result['acquiredSamples'] == 0 and result['nativeQualified'] is False
    result_cases = {case['id']: case for case in result['cases']}
    assert set(result_cases) == {name for name, _ in CASES}
    sealed = []
    for name, count in CASES:
        raw = run / 'actual' / (name + '-authored-raw.jsonl')
        data = read(raw, 16 * 1024**2)
        assert sha(data) == result_cases[name]['rawSha256'], 'changed-original-authored-log'
        packets, profile_text = [], None
        for line_number, line in enumerate(data.splitlines(keepends=True), 1):
            assert len(line) <= 1024**2, 'authored-record-line-cap'
            row = json.loads(line)
            if row.get('kind') != 'actual-precall-worker-input': continue
            # Exact original JSON.stringify record layout is required. A parsed
            # and reserialized approximate input is deliberately not accepted.
            assert line.startswith(PREFIX) and line.endswith(b'}\n'), 'original-packet-json-not-extractable'
            packet_bytes = line[len(PREFIX):-2]
            assert len(packet_bytes) <= 524288
            packet = json.loads(packet_bytes)
            assert packet == row['packet'] and packet['sequence'] == len(packets)
            assert packet['kind'] == 'native-worker-frame/v1'
            witness = packet.get('imuStartupWitness')
            assert isinstance(witness, dict) and isinstance(witness.get('profileBinding'), str), 'missing-original-profile-bytes'
            if profile_text is None: profile_text = witness['profileBinding']
            assert profile_text == witness['profileBinding'], 'captured-profile-changed'
            profile = json.loads(profile_text)
            assert packet['profileId'] == profile['declarationId'] and packet['worldEpoch'] == profile['worldEpoch']
            assert isinstance(packet.get('imuStartupOwner'), dict), 'missing-original-owned-create-sidecar'
            assert [packet['frame']['width'], packet['frame']['height']] == profile['resolution']
            target = out / (name + '-packet-' + str(len(packets)) + '.json')
            target.write_bytes(packet_bytes)
            packets.append({'path': str(target.resolve()), 'bytes': len(packet_bytes), 'sha256': sha(packet_bytes),
                            'sourceLine': line_number, 'sourceLineSha256': sha(line)})
        assert len(packets) == count, 'all-original-packets-required-no-selection'
        profile_bytes = profile_text.encode('utf-8')
        assert len(profile_bytes) <= 65536
        profile_path = out / (name + '-profile.json'); profile_path.write_bytes(profile_bytes)
        sealed.append({'id': name, 'sourceRaw': str(raw.resolve()), 'sourceRawBytes': len(data), 'sourceRawSha256': sha(data),
                       'profile': {'path': str(profile_path.resolve()), 'bytes': len(profile_bytes), 'sha256': sha(profile_bytes)}, 'packets': packets})
    return {'schema': 'sealed-authored-worker-precall-inputs/v1', 'status': 'sealed-original-authored-inputs',
            'sourceKind': 'retained-authored-packets-not-Android-acquisition', 'originalAttemptStatus': 'failed',
            'originalAttemptPlanSha256': PRIOR_SHA, 'originalReceipt': {'path': str((run/'receipt.json').resolve()), 'sha256': sha(receipt_bytes)},
            'originalResult': {'path': str((run/'actual/result.json').resolve()), 'sha256': sha(result_bytes)},
            'cases': sealed, 'packetCount': 4, 'profileCount': 3, 'packetsReconstructed': False,
            'originalRawSourceOrPixelValuesRewritten': False, 'nativeQualified': False, 'physicalAccuracy': None}
if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('--run', required=True); p.add_argument('--prior-plan', required=True); p.add_argument('--output', required=True)
    a = p.parse_args(); out = Path(a.output).resolve(); out.mkdir()
    try:
        seal = extract(Path(a.run), Path(a.prior_plan), out)
        encoded = (json.dumps(seal, indent=2)+'\n').encode(); (out/'seal.json').write_bytes(encoded)
        print(json.dumps({'status': seal['status'], 'packetCount': 4, 'profileCount': 3, 'sealSha256': sha(encoded)}))
    except BaseException as error:
        (out/'failure.json').write_text(json.dumps({'status':'failed-input-admission','error':str(error)[:200],'noReconstruction':True})+'\n')
        print(json.dumps({'status':'failed-input-admission','errorType':type(error).__name__})); sys.exit(1)
