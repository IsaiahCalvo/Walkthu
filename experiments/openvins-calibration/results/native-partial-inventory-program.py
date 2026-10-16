from pathlib import Path
import hashlib,json,shlex,struct
ROOT=Path('/workspace/scratch/openvins-calibration-external/build-attempts/8b1ddb82-c6b5-4feb-9a62-7e74a5aaf1d4')
BUILD=ROOT/'build'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
commands=json.loads((BUILD/'compile_commands.json').read_text())
by_output={}
for row in commands:
 a=shlex.split(row['command']); by_output[a[a.index('-o')+1]]=row
planned={line.split(': ',1)[0][6:] for line in (BUILD/'build.ninja').read_text().splitlines() if line.startswith('build CMakeFiles/') and '.cpp.o: CXX_COMPILER' in line and ('CMakeFiles/ov_msckf_lib.dir/' in line or 'CMakeFiles/walkthu_calibration_driver.dir/' in line)}
logs=[]
for line in (BUILD/'.ninja_log').read_text().splitlines():
 if line.startswith('#'):continue
 fields=line.split('\t')
 if len(fields)!=5:raise ValueError('Malformed native Ninja log')
 if fields[3] in planned: logs.append(fields)
if len(logs)!=len({row[3] for row in logs}):raise ValueError('Duplicate completed object record')
objects=[]
for start,end,mtime,name,commandhash in logs:
 p=BUILD/name; data=p.read_bytes()
 if data[:4]!=b'\x7fELF' or data[4:6]!=bytes([2,1]) or struct.unpack('<H',data[16:18])[0]!=1:raise ValueError('Not a64bit littleendian ELF relocatable')
 c=by_output[name]
 objects.append({'path':name,'bytes':len(data),'sha256':sha(p),'elf_type':'ET_REL','ninja_start_ms':int(start),'ninja_end_ms':int(end),'ninja_command_hash':commandhash,'source':c['file'],'source_sha256':sha(Path(c['file'])),'compile_command_sha256':hashlib.sha256(c['command'].encode()).hexdigest()})
completed={row['path'] for row in objects}
extra=sorted(str(p.relative_to(BUILD)) for p in BUILD.rglob('*.o') if str(p.relative_to(BUILD)) not in completed)
reference=next(x['command'] for x in commands if x['file'].endswith('/CpiV1.cpp'))
result={'scope':'Post-timeout original source/build artifact inventory only; no compile/native/data execution',
'attempt':ROOT.name,'native_build_receipt_sha256':sha(ROOT/'receipt.json'),'build_native_freeze_sha256':'a1eadd3db099555c9554f1345bd12902507ae2e42ca808f2e6909b8704f5d3c1',
'compilation_database_all_targets_entries':len(commands),'requested_target_compile_actions':len(planned),'requested_target_link_actions':2,'requested_target_total_actions':len(planned)+2,
'completed_ninja_registered_objects':len(objects),'remaining_requested_compile_actions':len(planned-completed),'objects':objects,'remaining_compile_outputs':sorted(planned-completed),'unregistered_object_paths':extra,
'completed_object_bytes':sum(x['bytes'] for x in objects),'library_exists':(BUILD/'libov_msckf_lib.so').exists(),'driver_exists':(BUILD/'walkthu_calibration_driver').exists(),
'build_descriptor_files':{name:sha(BUILD/name) for name in ['compile_commands.json','build.ninja','CMakeCache.txt','.ninja_log']},'representative_actual_compile_command':reference,
'no_success_claim':'No linked estimator/library/driver, loader trace, six parser smokes, eight native rejects or sensor/reference execution. Completed object reuse requires independent exact-source/flags/tool/hash review and separately approved budget.',
'inventory_program_sha256':sha(Path('/tmp/walkthu-openvins-partial-inventory.py'))}
out=Path('/workspace/scratch/indoor-openvins-calibration/experiments/openvins-calibration/results/native-timeout-partial-inventory.json');out.write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'path':str(out),'sha256':sha(out),'completed_ninja_objects':len(objects),'requested_compile_actions':len(planned),'remaining_compile_actions':len(planned-completed),'unregistered_objects':extra,'bytes':result['completed_object_bytes']}))
