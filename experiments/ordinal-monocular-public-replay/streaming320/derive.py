"""MIT. Copy genuine qualified streaming closure; only public-model admission changes.
No module/numerical/image execution. All relative backend namespace imports stay exact.
"""
import hashlib
import json
import pathlib
import posixpath
import re
import subprocess

H = pathlib.Path(__file__).resolve().parent
OLD = H.parent
REF = 'a6f82d0e'
EDITS = [
    ("'walkthu-declared-ordinal-camera-model/v1'", "'walkthu-provided-virtual-pinhole-model/v1'"),
    ("'explicit-developer-intrinsics-not-measured'", "'provided-ds-derived-virtual-camera-not-phone'"),
    ("'declared-zero-unmeasured'", "'rectified-projection-model-zero'"),
    ("'unsupported-declared-model'", "'unsupported-provided-virtual-model'")]
EXTRAS = [
    'ordinal-monocular-map-extension/LICENSE', 'ordinal-monocular-map-third-view/LICENSE',
    'ordinal-monocular-streaming-bootstrap/LICENSE', 'ordinal-monocular-streaming-bootstrap/owner-port.json',
    'ordinal-monocular-streaming-tracking/LICENSE', 'ordinal-monocular-tracking-v2/LICENSE',
    'ordinal-monocular-tracking-v2/derivation.json', 'ordinal-monocular-vo-v2/derivation.json',
    'ordinal-monocular-vo/LICENSE', 'ordinal-monocular-vo/vendor/JSFEAT-LICENSE',
    'ordinal-monocular-vo/vendor/derivation.json', 'ordinal-streaming-lineage/LICENSE']

def sha(body):
    return hashlib.sha256(body).hexdigest()

def read_git(path):
    return subprocess.check_output(['git', 'show', REF + ':' + path], cwd=H)

def port(source, target, changes):
    original = source if isinstance(source, bytes) else source.read_bytes()
    text = original.decode()
    proof = []
    for before, after in changes:
        count = text.count(before)
        assert count > 0 and after not in text, 'unambiguous-edit'
        text = text.replace(before, after)
        proof.append({'before': before, 'after': after, 'count': count})
    body = text.encode()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
    for edit in reversed(proof):
        assert text.count(edit['after']) == edit['count']
        text = text.replace(edit['after'], edit['before'])
    assert text.encode() == original
    return {'path': str(target.relative_to(H)), 'bytes': len(body), 'original_sha256': sha(original),
            'derived_sha256': sha(body), 'edits': proof, 'reverse_exact': True}

def main():
    full_ref = subprocess.check_output(['git', 'rev-parse', REF], cwd=H, text=True).strip()
    control_plan = json.loads(read_git('experiments/ordinal-monocular-streaming-tracking/checks/plan.json'))
    control_pins = {path[path.index('/experiments/') + 1:]: item for path, item in control_plan['pins'].items() if '/experiments/' in path}
    queue = ['experiments/ordinal-monocular-streaming-tracking/tracker.mjs']
    runtime = {}
    while queue:
        path = queue.pop()
        if path in runtime:
            continue
        body = read_git(path)
        assert len(body) <= 131072
        runtime[path] = body
        assert control_pins[path]['sha256'] == sha(body) and control_pins[path]['bytes'] == len(body), 'actual28-source-join'
        for value in re.findall(r'(?:from\s*|import\s*)[\'\"](\.[^\'\"]+)[\'\"]', body.decode()):
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), value))
            assert target.startswith('experiments/') and target.endswith(('.mjs', '.js', '.cjs'))
            queue.append(target)
    assert len(runtime) == 14
    proof = []
    for path in sorted(runtime):
        relative = path.removeprefix('experiments/')
        changes = EDITS if relative == 'ordinal-monocular-streaming-bootstrap/frame-owner.mjs' else []
        entry = port(runtime[path], H / 'backend' / relative, changes)
        entry.update(original_git_path=path, original_commit=full_ref, actual28_source_pin_match=True,
                     numerical_threshold_or_namespace_import_changed=False)
        proof.append(entry)
    for relative in EXTRAS:
        path = 'experiments/' + relative
        entry = port(read_git(path), H / 'backend' / relative, [])
        entry.update(original_git_path=path, original_commit=full_ref,
                     numerical_threshold_or_namespace_import_changed=False)
        proof.append(entry)
    adapter_changes = [
        ("import {createOrdinalFrameOwner,freeze} from './backend/ordinal-monocular-vo/contract.mjs';", "import {createStreamingFrameOwner,freeze} from './backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';"),
        ('160', '320'), ('120', '240'),
        ("const epoch='public-room1-'+caseName", "const epoch='public-room1-streaming320-'+caseName"),
        ('createOrdinalFrameOwner(options)', 'createStreamingFrameOwner(options)'),
        ("processingImplementationSha256:plan.processing_sha256,\n  model:", "processingImplementationSha256:plan.processing_sha256,\n  featureLineageContract:'monotonic-mint/v1',model:"),
        ("'walkthu-go-local-feature-read/v1'", "'walkthu-provided-public-local-feature-read/320x240-v1'")]
    entry = port(OLD / 'v2/adapter.mjs', H / 'adapter.mjs', adapter_changes)
    entry.update(original_public_path='../v2/adapter.mjs', semantic_scope='explicit streaming owner + provided320 dimensions/protocol/monotonic-mint contract; same input provenance joins')
    proof.append(entry)
    driver_changes = [("import {createPublicOrdinalInput} from './adapter.mjs';", "import {createPublicOrdinalInput} from './adapter.mjs';\nimport {normalizeCausalSourceJSON} from './normalize.mjs';"),('createFixedMapOrdinalTracker', 'createStreamingCameraTracker'),
                      ('buffer.length>100000', 'buffer.length>311300'), ('await read(76800)', 'await read(307200)'),
                      ('width:160', 'width:320'), ('height:120', 'height:240'),
                      ('h.width!==160', 'h.width!==320'), ('h.height!==120', 'h.height!==240'),
                      ('stride:640', 'stride:1280'),
                      ("normalizedRows.push(sha(JSON.stringify(normalized,(_k,v)=>typeof v==='string'&&(v===epoch||v.startsWith(epoch+':'))?'public-room1-normalized-world'+v.slice(epoch.length):v)))", 'normalizedRows.push(sha(normalizeCausalSourceJSON(normalized,binding)))')]
    entry = port(OLD / 'v2/driver.mjs', H / 'driver.mjs', driver_changes)
    entry.update(original_public_path='../v2/driver.mjs', semantic_scope='current canonical tracker/port and durable185 driver; explicit new backend and320 packet only')
    proof.append(entry)
    test_changes = [("import {createOrdinalFrameOwner} from './backend/ordinal-monocular-vo/contract.mjs';", "import {createStreamingFrameOwner} from './backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';"),
                    ('createOrdinalFrameOwner(', 'createStreamingFrameOwner('),
                    ('width:160', 'width:320'), ('height:120', 'height:240'),
                    ('[80,0,79.5,0,80,59.5,0,0,1]', '[160,0,159.5,0,160,119.5,0,0,1]'),
                    ('[81,0,79.5,0,80,59.5,0,0,1]', '[161,0,159.5,0,160,119.5,0,0,1]'),
                    ("'walkthu-go-local-feature-read/v1'", "'walkthu-provided-public-local-feature-read/320x240-v1'")]
    entry = port(OLD / 'v2/adapter.test.mjs', H / 'adapter.test.mjs', test_changes)
    entry.update(original_public_path='../v2/adapter.test.mjs', authored_control_cases=8)
    proof.append(entry)
    path = 'experiments/ordinal-monocular-tracking-v2-checks/prerequisites.py'
    entry = port(read_git(path), H / 'inherited_prerequisites.py', [('from run import digest, pinned', 'from evidence import digest, pinned')])
    entry.update(original_git_path=path, original_commit=full_ref,
                 semantic_scope='unchanged actual42/SAMEA/10scene/failed27 evidence predicates; bounded byte helper import only')
    proof.append(entry)
    (H / 'derivation.json').write_text(json.dumps({
        'schema': 'ordinal-public-streaming320-source-derivation/v1', 'original_commit': full_ref,
        'actual28_plan_sha256': '39595401a045f222dd474284a202bf753ea822442beda16103bc7f0bc409898b',
        'runtime_code_files': 14, 'license_and_original_derivation_metadata_files': 12,
        'backend_files': 26, 'public_adapter_driver_test_files': 3, 'inherited_evidence_import_only_ports': 1,
        'streaming_frame_owner_only_four_model_admission_literals_changed': True,
        'all_other_backend_and_import_and_threshold_bytes_exact': True,
        'old160_and_current320_frontend_experiments_changed': False,
        'files': proof}, indent=2, sort_keys=True) + '\n')
    print(json.dumps({'backend_files': 26, 'runtime_code_files': 14, 'binding_files': 3,
                      'numerical_or_provided_image_execution': False}))

if __name__ == '__main__':
    main()
