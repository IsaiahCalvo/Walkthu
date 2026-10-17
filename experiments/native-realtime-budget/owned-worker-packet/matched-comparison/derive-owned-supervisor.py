# SPDX-License-Identifier: MIT
# Source generation/reversal proof only. Does not launch any child.
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
original=Path('/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/endpoint-observer/supervise.py')
body=original.read_text();old=body
edits=[
 ('sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent))',"sys.path.insert(0,'/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/endpoint-observer')\nsys.path.insert(0,'/workspace/scratch/indoor-runtime/experiments/native-realtime-budget')\nfrom pool_guard import sample_tmp_pool,sample_owned_files,require_workspace_forecast"),
 ("row=watch.sample(stage);v=os.statvfs('/workspace')", "sample_tmp_pool(r)\n row=watch.sample(stage);v=os.statvfs('/workspace')"),
 ("r.update(plan_sha256=a.sha256,source_before=verify(),command=plan['command'],declared_file_cap_bytes=plan['file_cap_bytes']);watch=ResourceWatch(out);", "r.update(plan_sha256=a.sha256,source_before=verify(),command=plan['command'],declared_file_cap_bytes=plan['file_cap_bytes']);assert str(out.resolve())==plan['output_directory'] and out.parent.resolve()==pathlib.Path('/workspace/scratch/native-worker-assets-external').resolve(),'exact-workspace-output-required';temp=out/'owned-temp';assert str(temp.resolve())==plan['owned_temp_directory'];temp.mkdir(mode=0o700);r['owned_temp_directory']=str(temp.resolve());r['owned_temp_cap_bytes']=plan['owned_temp_cap_bytes'];r['artifact_cap_bytes']=plan['output_cap_bytes'];watch=ResourceWatch(out);"),
 ("row=sample('preflight');assert row['conservative_bytes']", "row=sample('preflight');require_workspace_forecast(row['disk_free'],plan['output_cap_bytes'],plan['owned_temp_cap_bytes']);assert row['conservative_bytes']"),
 ("env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']}", "env={**{k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']},'TMPDIR':str(temp.resolve())}"),
 ("sample('running');total=sum(x.stat().st_size for x in out.rglob('*')if x.is_file());assert total<=plan['output_cap_bytes'],'output-cap'", "sample('running');sample_owned_files(r,out,temp,plan['output_cap_bytes'],plan['owned_temp_cap_bytes'])"),
 ("r['remaining_owned']=cleanup(child)", "r['remaining_owned']=cleanup(child)\n try:\n  sample_tmp_pool(r)\n  if 'temp' in locals():sample_owned_files(r,out,temp,plan['output_cap_bytes'],plan['owned_temp_cap_bytes'])\n except BaseException as e:r.update(status='failed',post_filesystem_error=str(e)[:250])")
]
for before,after in edits:
 assert body.count(before)==1;body=body.replace(before,after)
reverse=body
for before,after in reversed(edits):assert reverse.count(after)==1;reverse=reverse.replace(after,before)
assert reverse==old
(HERE/'owned-supervise.py').write_text(body)
sha=lambda b:hashlib.sha256(b).hexdigest()
proof={'schema':'owned-matched-filesystem-supervisor-source-derivation/v1','status':'source-only-controls-and-runtime-unrun','original':str(original),'originalSha256':sha(original.read_bytes()),'derived':'owned-supervise.py','derivedSha256':sha(body.encode()),'edits':[{'before':before,'after':after}for before,after in edits],'inverseByteEqual':True,'onlyScope':'import relocation +independent tmp512 floor +owned workspace temp env +separate bounded filesystem accounting/forecast, no runtime/input/math/clock/affinity/cleanup ownership change','unchangedArtifactCapBytes':64*1024**2,'newOwnedTempCapBytes':128*1024**2,'workspaceReservePlusForecastBytes':704*1024**2,'sampleAndFinalTmpFloorBytes':512*1024**2,'managedLauncherModified':False}
(HERE/'owned-supervisor-derivation.json').write_text(json.dumps(proof,indent=2)+'\n');print(json.dumps({'status':proof['status'],'derivedSha256':proof['derivedSha256'],'inverseByteEqual':True}))
