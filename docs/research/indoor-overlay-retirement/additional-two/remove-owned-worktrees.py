import pathlib,subprocess,json,os,time
scan=json.loads(pathlib.Path('/tmp/walkthu-overlay-retirement-scan-stage2.json').read_text());assert not scan['active_references'] and not scan['inbound_aliases']
r={'schema':'walkthu-overlay-retirement-results-v1','started_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'authorization':'Root explicitly authorized two additional clean completed app-diagnosis worktrees after fresh admission, ordinary git worktree remove only, preserving all held/current paths.','scan_path':'/tmp/walkthu-overlay-retirement-scan-stage2.json','retirements':[]}
def free():s=os.statvfs('/workspace');return s.f_bavail*s.f_frsize
r['overlay_free_before_bytes']=free()
for d in scan['candidates']:
 if d['path'] not in scan['scanned_paths']:continue
 p=d['path'];head=subprocess.check_output(['git','-C',p,'rev-parse','HEAD'],text=True).strip();ref=subprocess.check_output(['git','-C',p,'symbolic-ref','HEAD'],text=True).strip();assert head==d['head']['output'].strip() and ref==d['branch']['output'].strip()
 assert not subprocess.check_output(['git','-C',p,'status','--porcelain=v1','--untracked-files=all'],text=True)
 assert subprocess.check_output(['git','rev-parse',ref],text=True).strip()==head
 ignored=subprocess.check_output(['git','-C',p,'ls-files','--others','--ignored','--exclude-standard'],text=True);assert ignored==d['ignored']['output']
 entry={'path':p,'head':head,'retained_ref':ref,'allocated_bytes_before':d['allocated_bytes'],'ignored_known_generated_or_symlinks':ignored.splitlines(),'free_before_bytes':free(),'argv':['git','worktree','remove',p]};r['retirements'].append(entry)
 z=subprocess.run(entry['argv'],capture_output=True,text=True);entry.update(exit_code=z.returncode,stdout=z.stdout,stderr=z.stderr,path_absent=not pathlib.Path(p).exists(),free_after_bytes=free())
 entry['retained_ref_after']=subprocess.check_output(['git','rev-parse',ref],text=True).strip();entry['retained_ref_matches']=entry['retained_ref_after']==head
 pathlib.Path('/tmp/walkthu-overlay-retirement-results-stage2.json').write_text(json.dumps(r,indent=2)+'\n')
 if z.returncode:break
r.update(overlay_free_after_bytes=free(),finished_utc=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),dirty_products_preserved=pathlib.Path('/workspace/scratch/indoor-products').exists(),current_audit_tree_preserved=pathlib.Path('/workspace/scratch/page-link-mvp-audit').exists())
r['observed_free_delta_bytes']=r['overlay_free_after_bytes']-r['overlay_free_before_bytes'];r['attribution_limit']='Concurrent writers may affect free-space deltas. No cache/SDK/archive/raw-data deletion or process signal.'
pathlib.Path('/tmp/walkthu-overlay-retirement-results-stage2.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r,indent=2))
