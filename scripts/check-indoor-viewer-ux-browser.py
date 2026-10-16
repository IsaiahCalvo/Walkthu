import hashlib,json,os,pathlib,signal,subprocess,time,urllib.request,uuid,sys
root=pathlib.Path(sys.argv[1]).resolve();attempt=str(uuid.uuid4())
external=root.parent/'viewer-xr-browser-external'/attempt
external.mkdir(parents=True,exist_ok=False)
env=os.environ.copy();env.update(NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_local_ui_fixture',WALKTHU_INDOOR_RUNTIME_URL='http://127.0.0.1:3057/dev/indoor-page-links/host',WALKTHU_PAGE_LINK_HOST_URL='http://127.0.0.1:3057/dev/indoor-page-links/host')
source_head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
source_app=subprocess.check_output(['git','rev-parse','HEAD:apps'],cwd=root,text=True).strip()
start=time.monotonic();server=None;worker=None;code=None;failure=None
log=external/'server.log';runlog=external/'browser.log'
def stop(p):
 if p is None:return
 try:os.killpg(p.pid,signal.SIGTERM)
 except ProcessLookupError:return
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:
  try:os.killpg(p.pid,signal.SIGKILL)
  except ProcessLookupError:pass
  p.wait(timeout=5)
try:
 with log.open('wb') as f:
  server=subprocess.Popen(['node',str(root/'node_modules/next/dist/bin/next'),'dev','--port','3057','--hostname','127.0.0.1'],cwd=root/'apps/web',env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  ready_until=time.monotonic()+120
  while True:
   if server.poll() is not None:raise RuntimeError('Next dev exited before readiness')
   try:
    with urllib.request.urlopen(env['WALKTHU_INDOOR_RUNTIME_URL'],timeout=3) as response:
     if response.status==200:break
   except Exception:
    if time.monotonic()>ready_until:raise TimeoutError('120-second server readiness cap')
    time.sleep(.5)
  for script,folder in [('check-indoor-runtime-browser.cjs','runtime')]:
   with runlog.open('ab') as browserlog:
    worker=subprocess.Popen(['node','scripts/'+script,str(external/folder)],cwd=root,env=env,stdout=browserlog,stderr=subprocess.STDOUT,start_new_session=True)
    code=worker.wait(timeout=180)
   if code:raise RuntimeError(f'{script} exit {code}')
except Exception as e:failure=repr(e)
finally:stop(worker);stop(server)
result={'schema':'walkthu-integrated-viewer-browser-attempt-v1','attempt':attempt,'source_commit':source_head,'app_tree':source_app,'post_app_tree':subprocess.check_output(['git','rev-parse','HEAD:apps'],cwd=root,text=True).strip(),'script_sha256':hashlib.sha256((root/'scripts/check-indoor-runtime-browser.cjs').read_bytes()).hexdigest(),'elapsed_s':time.monotonic()-start,'browser_exit':code,'failure':failure,'server_readiness_cap_s':120,'browser_cap_s_per_command':180,'browser_commands':['check-indoor-runtime-browser.cjs'],'external_artifact_directory':str(external),'evidence_limits':['Authored WebXR hardware and movement inputs; no sensor hardware, acquisition/calibration or phone accuracy qualification.','Actual viewer route, PDF rendering, WebXR provider, shared engine and local journal.']}
if result['post_app_tree']!=source_app:result['failure']='App source changed during browser execution'
(external/'attempt.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result));raise SystemExit(1 if result['failure'] else 0)
