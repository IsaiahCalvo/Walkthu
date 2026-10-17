"""One actual Next dev + real viewer browser attempt, no customer credentials."""
import time
START=time.monotonic();WORK_END=START+355
import argparse,hashlib,json,os,resource,socket,subprocess,sys,types,urllib.error,urllib.request
from pathlib import Path
from common import M,load_plan,pin,verify_sources,write_json
H=Path(__file__).resolve().parent

def identity(p):
    try:
        s=Path('/proc/'+str(p.pid)+'/stat').read_text();f=s[s.rfind(')')+2:].split()
        return {'pid':p.pid,'start_ticks':f[19],'group':int(f[2])}
    except FileNotFoundError:return {'pid':p.pid,'start_ticks':None,'group':None,'identity':'not-observed'}

def install_links(root,source):
    """Link installed tools; override workspace aliases to THIS source checkout."""
    def farm(target,original):
        if target.exists():raise ValueError('fresh dependency farm required')
        target.mkdir(parents=True)
        for p in original.iterdir():
            if p.name.startswith('.') or p.name=='@walkthrough':continue
            (target/p.name).symlink_to(p,target_is_directory=p.is_dir())
        scope=target/'@walkthrough';scope.mkdir()
        for name,p in [('shared',root/'packages/shared'),('web',root/'apps/web')]:
            (scope/name).symlink_to(p,target_is_directory=True)
    farm(root/'node_modules',source/'node_modules')
    farm(root/'apps/web/node_modules',source/'apps/web/node_modules')
    # No default package/cache output may point at the protected main checkout.
    for base in (root/'node_modules',root/'apps/web/node_modules'):
        if (base/'@walkthrough/shared').resolve()!=root/'packages/shared':raise ValueError('workspace source alias escaped')

def main():
    q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
    plan=load_plan(a.plan,a.sha256);root=Path(plan['source_root']);external=Path(plan['external_root']);out=external/'worker'
    processes=[];commands=[];failure=None;after=False;cleanup=None;browser_results=None;browser_before=None;browser_after=None;head=None;tool_start=None
    # Outer owner has already created external/owner and granted fresh admission.
    out.mkdir();tmp=external/'tmp';tmp.mkdir();cache=external/'cache';cache.mkdir();home=external/'home';home.mkdir()
    owner_raw=Path(plan['owner']['path']).read_bytes()
    if hashlib.sha256(owner_raw).hexdigest()!=plan['owner']['sha256']:raise ValueError('cleanup owner binding')
    owner=types.ModuleType('page_link_cleanup');owner.__file__=plan['owner']['path'];exec(compile(owner_raw,plan['owner']['path'],'exec'),owner.__dict__);owner.enable_subreaper()
    def check_git():
        for path,expected in plan['app_trees'].items():
            actual=subprocess.check_output(['git','rev-parse','HEAD:'+path],cwd=root,text=True,timeout=min(10,max(.01,WORK_END-time.monotonic()))).strip()
            if actual!=expected:raise ValueError('unchanged actual app tree required')
        dirty=subprocess.check_output(['git','status','--porcelain','--untracked-files=all','--','apps','packages','experiments/visual-features','experiments/native-auxiliary-adapter',str(H.relative_to(root))],cwd=root,text=True,timeout=min(10,max(.01,WORK_END-time.monotonic())))
        if dirty:raise ValueError('committed isolated source required')
    def child_limits():
        resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M))
    try:
        verify_sources(plan);check_git()
        if (root/'apps/web/.next').exists() or (root/'node_modules').exists() or (root/'apps/web/node_modules').exists():raise ValueError('one-shot checkout/output freshness required; preserve any previous attempt')
        browser_path=Path(plan['chromium_metadata']['path']);st=browser_path.stat()
        if any(getattr(st,k)!=v for k,v in plan['chromium_metadata']['stat'].items()):raise ValueError('reviewed browser metadata drift before body hash')
        browser_before=pin(browser_path)
        head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True,timeout=10).strip()
        install_links(root,Path(plan['protected_main']))
        # No copied dependencies, SDKs, fonts or browser caches; no install command.
        env={'PATH':str(Path(plan['node']['path']).parent)+':/usr/bin:/bin','LANG':'C.UTF-8','HOME':str(home),
            'TMPDIR':str(tmp),'TMP':str(tmp),'TEMP':str(tmp),'XDG_CACHE_HOME':str(cache),
            'NODE_COMPILE_CACHE':str(cache/'node'),'NEXT_TELEMETRY_DISABLED':'1','CI':'1',
            'NEXT_PUBLIC_SUPABASE_URL':'http://127.0.0.1:54321','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_local_ui_fixture',
            'NODE_OPTIONS':'--max-old-space-size=1536 --require='+str(H/'deny-external-network.cjs'),'NODE_ENV':'development',
            'PAGE_LINK_NETWORK_REFUSAL_LOG':str(out/'server-network-refusals.jsonl')}
        with socket.socket() as s:s.bind(('127.0.0.1',3067))
        argv=[plan['node']['path'],str(root/'node_modules/next/dist/bin/next'),'dev','--webpack','--port','3067','--hostname','127.0.0.1']
        with (out/'server.log').open('xb') as log:
            server=subprocess.Popen(argv,cwd=root/'apps/web',env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=child_limits)
        processes.append(server);commands.append({'kind':'next-server','argv':argv,'identity':identity(server),'actual_exit':None})
        ready_start=time.monotonic();ready_end=min(ready_start+120,WORK_END-45)
        while True:
            if server.poll() is not None:raise RuntimeError('Next exited before readiness')
            if time.monotonic()>=ready_end:raise TimeoutError('readiness observed at/after120s or remaining work budget')
            with (out/'server.log').open('rb') as log:ready_log=b'Ready' in log.read(65536)
            if ready_log:
                try:
                    with urllib.request.urlopen('http://127.0.0.1:3067/dev/indoor-page-links/host',timeout=min(2,max(.01,ready_end-time.monotonic()))) as r:
                        body=r.read(2*M+1)
                        if len(body)>2*M:raise ValueError('readiness body cap')
                        if r.status==200 and b'Synthetic PDF' in body:break
                except (TimeoutError,urllib.error.URLError):pass
            time.sleep(.1)
        ready_observed=time.monotonic()
        if ready_observed>=ready_end:raise TimeoutError('late readiness observation')
        commands[0]['readiness_observed_s']=ready_observed-ready_start
        browser_env={**env,'NODE_OPTIONS':'--max-old-space-size=384 --require='+str(H/'deny-external-network.cjs'),'WALKTHU_PLAYWRIGHT_MODULE':plan['playwright_module'],
            'WALKTHU_CHROMIUM_EXECUTABLE':str(browser_path)}
        argv=[plan['node']['path'],str(H/'scenario.cjs'),str(out/'browser')]
        tool_start=time.monotonic();tool_end=min(tool_start+210,WORK_END-25)
        if tool_end<=tool_start:raise TimeoutError('no browser phase budget')
        with (out/'browser.log').open('xb') as log:
            browser=subprocess.Popen(argv,cwd=root,env=browser_env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=child_limits)
        processes.append(browser);command={'kind':'browser-scenario','argv':argv,'identity':identity(browser),'actual_exit':None,'cap_s':tool_end-tool_start};commands.append(command)
        try:command['actual_exit']=browser.wait(timeout=tool_end-time.monotonic())
        finally:command['actual_exit']=browser.poll();command['observed_wall_s']=time.monotonic()-tool_start
        if time.monotonic()>=tool_end:raise TimeoutError('late browser completion observation')
        if command['actual_exit']!=0:raise ValueError('browser scenario failed')
        browser_results=pin(out/'browser/results.json');r=json.loads((out/'browser/results.json').read_bytes())
        if r['passed'] is not True or len(r['cases'])!=2 or not all(v['state']=='passed' and v['contextClosed'] for v in r['cases']):raise ValueError('complete actual browser outcome required')
    except BaseException as e:failure=type(e).__name__+': '+str(e)
    finally:
        # Normal server termination is expected here, before the independent outer
        # owner examines residue. A stuck/unknown descendant cannot become pass.
        cleanup=owner.cleanup(processes,min(WORK_END,time.monotonic()+18))
        for p,c in zip(processes,commands):c['actual_exit']=p.poll()
        if cleanup['remaining']:failure=failure or 'owned children remain after inner cleanup'
        try:
            verify_sources(plan);check_git();after=True
            if browser_before is not None:browser_after=pin(plan['chromium_metadata']['path'])
            if browser_before!=browser_after:raise ValueError('actual Chromium pre/post bytes differ')
        except BaseException as e:failure=failure or 'postguard: '+type(e).__name__+': '+str(e);after=False
    if time.monotonic()>=WORK_END:failure=failure or 'worker observed completion at/after355s'
    passed=failure is None and after and browser_results is not None and not cleanup['remaining']
    receipt={'schema':'walkthu-current-page-link-browser-worker/v1','status':'passed' if passed else 'failed','child_exit':0 if passed else 1,
        'source_unchanged':after,'source_head':head,'app_base':plan['app_base'],'elapsed_s':time.monotonic()-START,'commands':commands,
        'cleanup':cleanup,'remaining_owned':cleanup['remaining'],'failure':failure,'browser_results':browser_results,
        'chromium_before':browser_before,'chromium_after':browser_after,'browser_passed_cases':2 if passed else 0,
        'network_guard':'harness preloaded in Next/driver and inherited normal workers; Node net/tls/DNS, not OS/native-addon sandbox',
        'server_network_refusals':pin(out/'server-network-refusals.jsonl') if (out/'server-network-refusals.jsonl').exists() else None,
        'fonts':'genuine Next dev fallback on blocked font request; no font/application/CSS substitution',
        'browser_transport_decision':os.environ.get('PAGE_LINK_BROWSER_TRANSPORT_DECISION'),
        'limits':{'no_customer_assets':True,'no_uploads':True,'no_native_or_physical_qualification':True,'browser_binary_expected_sha_before_runtime':None}}
    p=out/'receipt.json';write_json(p,receipt)
    print(json.dumps({'receipt':str(p),'sha256':pin(p)['sha256']}),flush=True)
    return 0 if passed else 1
if __name__=='__main__':raise SystemExit(main())
