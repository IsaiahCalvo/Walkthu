"""MIT. Authored new-destination/source-inverse controls only, no original disk."""
import hashlib,json,pathlib,sys
HERE=pathlib.Path(__file__).resolve().parent
names=['forensic_destination.py','derive-forensic-tmp.py','quarantine_avd_tmp.py','test_forensic_destination.py','forensic-derivation.json','freeze-forensic.py','run-forensic.py']
files=[HERE/n for n in names]+[pathlib.Path(sys.executable).resolve(),pathlib.Path(json.loads((HERE/'forensic-derivation.json').read_bytes())['original_path'])]
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
python=pathlib.Path(sys.executable).resolve()
plan={'schema':'walkthu-full-vio-tmp-forensic-destination-controls/v1','JSON_is_execution_authorization':False,
 'python':str(python),'argv':[str(python),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_forensic_destination.py','-v'],
 'pins':{str(p):item(p)for p in sorted(set(files))},'controls':8,
 'limits':{'whole_seconds':60,'work_seconds':50,'cpu':[2],'own_bytes':512*1024**2,'other_bytes':1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},
 'scope':'Source exact inverse and authored NEW destination/forecast only; no SDK/AVD/copy/compiler/guest/native execution. Future full forensic copy plus512MiB tmp/128MiB workspace floors mandatory.',
 'full_OS_stdlib_DSO_attestation':False}
p=HERE/'forensic-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(plan['pins']),'sha256':item(p)['sha256'],'source_only':True}))
