"""MIT. Research cohort/byte-bound derivatives only; never decode provided images."""
import hashlib
import json
from pathlib import Path

H = Path(__file__).resolve().parent
P = H.parent

def sha(body):
    return hashlib.sha256(body).hexdigest()

def port(source, target, edits):
    original = source.read_bytes()
    text = original.decode()
    proof = []
    for before, after in edits:
        assert text.count(before) == 1 and after not in text, 'unambiguous-count-or-import-edit'
        text = text.replace(before, after)
        proof.append({'before': before, 'after': after, 'count': 1})
    body = text.encode()
    target.write_bytes(body)
    for edit in reversed(proof):
        assert text.count(edit['after']) == 1
        text = text.replace(edit['after'], edit['before'])
    assert text.encode() == original
    return {'source': str(source), 'path': str(target), 'source_sha256': sha(original),
            'derived_sha256': sha(body), 'bytes': len(body), 'edits': proof, 'reverse_exact': True}

def main():
    records = [
        port(P.parent / 'resolution320/producer.py', H / 'producer.py', [
            ("COUNTS={'nominal':121,'prefix':61,'empty':1,'frozen':2}",
             "COUNTS={'nominal':601,'prefix':301,'empty':1,'frozen':2}")]),
        port(P / 'adapter.mjs', H / 'adapter.mjs', [
            ("from './backend/", "from '../backend/"),
            ("const epoch='public-room1-streaming320-'+caseName", "const epoch='public-room1-streaming320-long601-'+caseName")]),
        port(P / 'driver.mjs', H / 'driver.mjs', [
            ("from './normalize.mjs'", "from '../normalize.mjs'"),
            ('totalBytes>8*1024*1024', 'totalBytes>40*1024*1024')])]
    (H / 'derivation.json').write_text(json.dumps({
        'schema': 'provided-streaming320-long601-count-only-derivation/v1',
        'original185_unchanged': True, 'numerical_or_pixel_threshold_or_projection_edits': False,
        'research_only_case_bytes_changed': [8388608, 41943040],
        'row_bytes_unchanged': 65536, 'packet_bytes_unchanged': 311300,
        'edits': records}, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'source_only_derivatives': 3, 'provided_images_or_geometry_executed': False}))

if __name__ == '__main__':
    main()
