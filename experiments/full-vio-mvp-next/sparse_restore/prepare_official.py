"""MIT. Metadata-only official434 plan, never read an archive/SDK/AVD body."""
import hashlib,json,sys,zlib
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/android-cloud-runtime')
OPTIONS=Path('/workspace/scratch/indoor-runtime/docs/research/android-cloud-runtime-options.json')
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
r=json.loads((BASE/'receipt.json').read_bytes());extraction=json.loads((BASE/'extraction-checks/receipt.json').read_bytes());options=json.loads(OPTIONS.read_bytes())
files={x['path'][4:]:{'bytes':x['bytes'],'sha256':x['sha256'],'mode':int(x['mode'],8)}for x in extraction['files']}
if len(files)!=434 or sum(x['bytes']for x in files.values())!=2703224655 or not extraction['all_regular_body_crc_verified']:raise ValueError('exact-prior434-logical-inventory')
packages={}
for p in r['packages']:
    prefix={'emulator':'emulator/','platform-tools':'platform-tools/'}.get(p['package'],'system-images/android-35/default/x86_64/')
    destinations={n:v for n,v in files.items()if n.startswith(prefix)}
    members={(n if p['package']in('emulator','platform-tools')else n.removeprefix('system-images/android-35/default/')):n for n in destinations}
    directories=sorted({str(parent)for n in members for parent in Path(n).parents if str(parent)!='.'})
    packages[p['package']]={'url':p['url'],'bytes':p['compressed_bytes'],'sha256':p['sha256'],'publisher_SHA1':p['publisher_checksum']['value'],'members':members,'directories':directories,'expected_files':len(members),'logical_bytes':sum(v['bytes']for v in destinations.values())}
if sum(p['expected_files']for p in packages.values())!=434:raise ValueError('all-package-member-partition')
plan={'schema':'walkthu-exact-official-sparse-SDK-restore-plan/v2','release':False,'actual_execution_authorized':False,'expected':files,'packages':packages,'runtime_source_pins':[item(HERE/n)for n in ['sparse_sdk.py','stream_zip32.py','restore_official.py']]+[item(Path(sys.executable).resolve())],'zlib_module_origin':zlib.__spec__.origin,'full_stdlib_DSO_attestation':False,'source_metadata_pins':[item(BASE/'receipt.json'),item(BASE/'extraction-checks/receipt.json'),item(OPTIONS)],'license':options['licenses'],'SDK_logical_bytes':2703224655,'known_previous_source_inventory_version_gate_failed':extraction['status']=='failed','archive_body_read_or_downloaded':False,'full_archive_retention_required':False,'ZIP_support':'Forward-only ZIP32, stored/deflate and descriptors; encryption/ZIP64/multidisk/unknown directories or modes fail closed. Actual official headers not newly read.','resource_policy':{'stage_seconds':600,'own_process_bytes':64*1024**2,'inside_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'workspace_floor_bytes':128*1024**2,'TMP_floor_bytes':512*1024**2,'original_guest_full_TMP_copy_floor_bytes':1532596224,'automatic_guest_boot_or_warm_restore':False,'allocation_savings_assumed_bytes':0,'exact_later_joint_root_review_required':True}}
p=HERE/'official-plan.json';p.write_text(json.dumps(plan,indent=2,sort_keys=True)+'\n');print(json.dumps({'files':434,'packages':{n:v['expected_files']for n,v in packages.items()},'plan_sha256':item(p)['sha256'],'metadata_only':True}))
