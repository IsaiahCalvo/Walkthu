"""MIT. Derive destination-only forensic source; no disk copy, SDK or guest."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
SOURCE=pathlib.Path('/workspace/scratch/native-basalt-android-smoke-external/RAM-warm-rebind-3f26128e5e46435fbcaefe236a112a76/bound/runtime-source/quarantine_avd.py')
EXPECTED='0d555aa510ca9a6d4f589fdcae109e189f853bc22ef07e58015410cd7f3c5610'
raw=SOURCE.read_bytes()
if hashlib.sha256(raw).hexdigest()!=EXPECTED:raise ValueError('immutable-original-forensic-source')
s=raw.decode();edits=[
 ('def quarantine(source, destination, expected, deadline, allocated_cap=1024 * MIB):',
  'from forensic_destination import new_tmp_destination\n\ndef quarantine(source, destination, expected, deadline, allocated_cap=1024 * MIB):'),
 ('    source, destination = Path(source), Path(destination)','    source, destination = Path(source), new_tmp_destination(destination)'),
 ("        if available.f_bavail * available.f_frsize < 128 * MIB:\n            raise ValueError('NEW-workspace-forensic-copy-reached128MiB-floor')",
  "        if available.f_bavail * available.f_frsize < 512 * MIB:\n            raise ValueError('NEW-tmp-forensic-copy-reached512MiB-floor')\n        workspace_space = os.statvfs('/workspace')\n        if workspace_space.f_bavail * workspace_space.f_frsize < 128 * MIB:\n            raise ValueError('workspace128MiB-floor-during-tmp-forensic-copy')"),
 ('estimated_copy + 128 * MIB','estimated_copy + 512 * MIB'),
 ("'required_reserve_bytes': 128 * MIB","'required_reserve_bytes': 512 * MIB"),
 ("    parser.add_argument('--owned-run-root', type=Path, required=True)","    parser.add_argument('--owned-run-root', type=Path, required=True)\n    parser.add_argument('--forensic-destination', type=Path, required=True)"),
 ("root / 'avd/WalkthuCloud35.avd', root / 'quarantined-avd'", "root / 'avd/WalkthuCloud35.avd', args.forensic_destination")]
for before,after in edits:
 if s.count(before)!=1:raise ValueError('exact-one-destination-source-anchor')
 s=s.replace(before,after)
(HERE/'quarantine_avd_tmp.py').write_text(s)
(HERE/'forensic-derivation.json').write_text(json.dumps({'schema':'walkthu-new-tmp-forensic-source/v1','original_path':str(SOURCE),'original_sha256':EXPECTED,
 'derived_sha256':hashlib.sha256(s.encode()).hexdigest(),'edits':[{'before':a,'after':b}for a,b in edits],
 'source_inventory_sparse_copy_hashes_namespace_fence_and_allocation_limit_unchanged':True,
 'new_destination_only':True,'old_source_or_AVD_or_runtime_modified':False,'SDK_disk_copy_or_guest_executed':False,
 'future_runtime_binding_and_actual_copy_required':True},indent=2)+'\n')
