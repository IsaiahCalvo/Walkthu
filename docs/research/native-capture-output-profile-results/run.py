import time
started=time.monotonic()
import hashlib,json,os,pathlib,signal,subprocess,uuid
root=pathlib.Path('/workspace/scratch/indoor-capture-output-profile')
out=pathlib.Path('/workspace/scratch/capture-output-profile-checks')/str(uuid.uuid4());out.mkdir()
node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
java='/usr/lib/jvm/java-21-openjdk-amd64/bin/java'
cap=300;deadline=started+cap;groups=[]
owned=subprocess.check_output(['git','diff','--name-only','a2b4eda','HEAD'],cwd=root,text=True).splitlines()
source_files=[p for p in owned if p.endswith(('.ts','.tsx','.kt'))]
sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
before={p:sha(root/p) for p in source_files}
r={'schema':'native-capture-output-profile-focused-results/v1','state':'running','source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'whole_cap_s':cap,'affinity':[0],'concurrency':'Tracking CPU1 smoke; Score then JS CPU2; Activity O3 CPU3; root release grants this CPU0 only','source_before':before,'node':{'path':node,'sha256':sha(node)},'commands':[],'hardware_qualification':False,'android_api_compilation':False,'basalt_default_promoted':False,'checks_directory':str(out)}
def save():
 p=out/'receipt.tmp';p.write_text(json.dumps(r,indent=2)+'\n');os.replace(p,out/'receipt.json')
def live_group(g):
 found=[]
 for p in pathlib.Path('/proc').iterdir():
  if p.name.isdigit():
   try:
    stat=(p/'stat').read_text().rsplit(')',1)[1].split()
    if int(stat[2])==g and stat[0]!='Z':found.append(int(p.name))
   except (OSError,ValueError,IndexError):pass
 return found
def configure():os.setsid();os.sched_setaffinity(0,{0})
def run(name,argv,cwd,childcap):
 remaining=deadline-time.monotonic()-8
 if remaining<=0:r['commands'].append({'name':name,'state':'not-executed','reason':'whole-budget-exhausted'});save();return
 entry={'name':name,'argv':argv,'cwd':str(cwd),'cap_s':min(childcap,remaining),'state':'started'};r['commands'].append(entry);save()
 t=time.monotonic();log=out/(name+'.log')
 with log.open('wb') as f:
  p=subprocess.Popen(argv,cwd=cwd,stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,preexec_fn=configure);groups.append(p.pid);entry['pgid']=p.pid;save()
  try:code=p.wait(timeout=entry['cap_s']);entry['timed_out']=False
  except subprocess.TimeoutExpired:
   entry['timed_out']=True
   os.killpg(p.pid,signal.SIGTERM)
   try:code=p.wait(timeout=2)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);code=p.wait(timeout=2)
 entry.update(state='terminal',exit_code=code,wall_s=time.monotonic()-t,log_sha256=sha(log),live_owned_after=live_group(p.pid));save()
 print(json.dumps({k:entry[k] for k in ['name','exit_code','wall_s','timed_out','live_owned_after']}),flush=True)
try:
 save()
 r['node']['version']=subprocess.check_output([node,'--version'],text=True).strip()
 r['shared_dependency_source']=str((root/'node_modules/@walkthrough/shared').resolve());save()
 run('shared-tests',[node,str(root/'node_modules/vitest/vitest.mjs'),'run','src/indoor/android-capture-output-profile.test.ts','src/indoor/android-capture-qualification.test.ts','src/indoor/android-video-calibration.test.ts','--maxWorkers=1'],root/'packages/shared',45)
 run('mobile-tests',[node,str(root/'node_modules/vitest/vitest.mjs'),'run','src/features/capture/indoor-capture-output-profile.test.ts','src/features/capture/IndoorCaptureSession.output-profile.test.ts','src/features/capture/indoor-capture-controller.test.ts','src/features/capture/IndoorCaptureSession.metadata.test.ts','--maxWorkers=1'],root/'apps/mobile',90)
 lint=[p for p in source_files if p.endswith(('.ts','.tsx'))]
 run('scoped-lint',[node,str(root/'node_modules/eslint/bin/eslint.js'),'--config','apps/web/eslint.config.mjs',*lint],root,45)
 run('shared-types',[node,str(root/'node_modules/typescript/bin/tsc'),'--noEmit','-p','packages/shared/tsconfig.json'],root,45)
 run('mobile-types',[node,str(root/'node_modules/typescript/bin/tsc'),'--noEmit','-p','apps/mobile/tsconfig.json'],root,120)
 acquisition=pathlib.Path('/workspace/scratch/walkthu-android-kotlin-tools/acquisition/9fc68a6b-6bfd-4f0a-9bae-ccfedb0f5f52/receipt.json')
 tools=json.loads(acquisition.read_bytes());r['kotlin_tool_acquisition']={'path':str(acquisition),'sha256':sha(acquisition)}
 jars=[];r['kotlin_jars']=[]
 for a in tools['artifacts']:
  observed=sha(a['path']);expected=a['observed_sha256']
  if observed!=expected:raise RuntimeError('cached-kotlin-tool-identity-mismatch')
  jars.append(a['path']);r['kotlin_jars'].append({'path':a['path'],'sha256':observed})
 r['java']={'path':java,'sha256':sha(java)};save()
 std=next(p for p in jars if p.endswith('kotlin-stdlib-2.1.20.jar'));classes=out/'classes';classes.mkdir()
 module=root/'apps/mobile/modules/walkthu-indoor-capture'
 contracts=module/'android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt'
 kt=[str(contracts),str(module/'android/controls/CaptureContractsControls.kt'),str(module/'android/controls/CaptureOutputProfileControls.kt')]
 r['existing_kotlin_controls_sha256']=sha(kt[1]);save()
 compile_argv=[java,'-Xmx512m','-cp',os.pathsep.join(jars),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-stdlib','-no-reflect','-classpath',std,'-d',str(classes),*kt]
 kotlin_start=time.monotonic();run('kotlin-compile',compile_argv,root,90)
 if r['commands'][-1].get('exit_code')==0:
  for name in ['CaptureContractsControlsKt','CaptureOutputProfileControlsKt']:
   run(name,[java,'-Xmx128m','-cp',os.pathsep.join([str(classes),std]),'expo.modules.walkthuindoorcapture.'+name],root,max(.1,90-(time.monotonic()-kotlin_start)))
 else:r['kotlin_mains']='not-executed-compile-failed'
except BaseException as e:
 r.update(error_class=type(e).__name__,error=str(e))
finally:
 cleanup=time.monotonic();r['cleanup_original_live']={str(g):live_group(g) for g in groups}
 for g in groups:
  if live_group(g):
   try:os.killpg(g,signal.SIGKILL)
   except ProcessLookupError:pass
 r['final_live_owned']={str(g):live_group(g) for g in groups};r['cleanup_wall_s']=time.monotonic()-cleanup
 r['source_after']={p:sha(root/p) for p in source_files};r['source_unchanged']=r['source_after']==before
 r['whole_wall_s']=time.monotonic()-started;r['within_budget']=r['whole_wall_s']<=cap
 r['state']='passed' if not r.get('error') and len(r['commands'])==8 and all(c.get('exit_code')==0 and not c.get('timed_out') and not c.get('live_owned_after') for c in r['commands']) and r['source_unchanged'] and r['within_budget'] and not any(r['final_live_owned'].values()) else 'failed'
 save();print('FINAL '+json.dumps({'state':r['state'],'whole_wall_s':r['whole_wall_s'],'receipt':str(out/'receipt.json'),'receipt_sha256':sha(out/'receipt.json'),'final_live_owned':r['final_live_owned']}),flush=True)
