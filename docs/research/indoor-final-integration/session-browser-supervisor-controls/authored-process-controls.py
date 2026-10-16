"""Authored process controls only. No browser/native/source import. Execute only after CPU release."""
import ctypes, hashlib, json, os, pathlib, signal, subprocess, sys, time, uuid
TARGET = pathlib.Path(sys.argv[1]).resolve()
EXPECTED = sys.argv[2]
OUT = pathlib.Path('/tmp/walkthu-session-browser-supervisor-control-runs') / str(uuid.uuid4())
START = time.monotonic(); DEADLINE = START + 24
OUT.mkdir(parents=True, exist_ok=False)
STATE = {'schema': 'walkthu-session-browser-supervisor-authored-process-controls-v1', 'state': 'pending', 'source_sha256': EXPECTED, 'cases': [], 'execution_limit_s': 24, 'limits': ['Fake node executable runs authored Python HTTP server only.', 'No source import, actual Next/browser/native/sensor/customer data or numerical execution.']}
def save(): (OUT/'receipt.json').write_text(json.dumps(STATE, indent=2)+'\n')
save()
def remaining(cap=2):
    value = min(cap, DEADLINE-time.monotonic())
    if value <= 0: raise TimeoutError('authored control whole deadline')
    return value

def identity(pid):
    try:
        fields = pathlib.Path(f'/proc/{pid}/stat').read_text().split(') ', 1)[1].split()
        return {'pid': pid, 'state': fields[0], 'start_ticks': int(fields[19])}
    except (OSError, ValueError): return None

def same_live(item):
    current = identity(item['pid']) if item else None
    return bool(current and current['start_ticks'] == item['start_ticks'] and current['state'] != 'Z')

def kill_owned(item):
    if same_live(item):
        try: os.killpg(item['pid'], signal.SIGKILL)
        except ProcessLookupError: pass

def reap():
    try:
        while os.waitpid(-1, os.WNOHANG)[0]: pass
    except ChildProcessError: pass

FAKE_NODE = '''#!/usr/bin/python3
import http.server,json,os,pathlib,time
root=pathlib.Path(os.environ['WALKTHU_CONTROL_DIR'])
fields=pathlib.Path('/proc/self/stat').read_text().split(') ',1)[1].split()
(root/'server.json').write_text(json.dumps({'pid':os.getpid(),'start_ticks':int(fields[19])}))
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  (root/'request-entered').write_text('Waiting before headers; signal must interrupt urlopen, not retry sleep.')
  time.sleep(60)
  self.send_response(503); self.end_headers()
 def log_message(self,*args):pass
http.server.HTTPServer(('127.0.0.1',3057),Handler).serve_forever()
'''

def fixture(name):
    case = OUT/name; repo=case/'repo'; tools=case/'tools'
    (repo/'apps/web').mkdir(parents=True); (repo/'packages').mkdir(); (repo/'scripts').mkdir(); tools.mkdir()
    for path in ['apps/web/fixture.txt','packages/fixture.txt','package.json','package-lock.json','scripts/check-indoor-runtime-browser.cjs','scripts/check-camera-observations-browser.cjs','scripts/session-archive-browser-reader.cjs']:
        (repo/path).write_text('{}\n' if path.endswith('.json') else 'authored fixture, never executable app\n')
    source=TARGET.read_bytes()
    assert hashlib.sha256(source).hexdigest()==EXPECTED, 'source changed before fixture copy'
    (repo/'scripts/check-indoor-session-viewer-browser.py').write_bytes(source)
    fake=tools/'node'; fake.write_text(FAKE_NODE); fake.chmod(0o755)
    for args in [['init','-q'],['add','.'],['-c','user.name=Authored Control','-c','user.email=control@example.invalid','commit','-qm','authored process fixture']]:
        subprocess.run(['git',*args],cwd=repo,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=remaining())
    return case,repo,tools

def run_case(name, sig=None):
    case,repo,tools=fixture(name)
    if sig is None: (repo/'apps/web/fixture.txt').write_text('authored dirty input\n')
    env=os.environ.copy(); env['PATH']=str(tools)+os.pathsep+env['PATH']; env['WALKTHU_CONTROL_DIR']=str(case)
    log=case/'supervisor.log'; process=None; child=None; captured={}; error=None
    try:
        with log.open('wb') as output:
            process=subprocess.Popen([sys.executable,str(repo/'scripts/check-indoor-session-viewer-browser.py'),str(repo)],env=env,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
            parent=identity(process.pid)
            if sig is not None:
                until=time.monotonic()+remaining(5)
                while not (case/'request-entered').exists():
                    if process.poll() is not None: raise AssertionError('supervisor exited before authored blocked request')
                    if time.monotonic()>=until: raise TimeoutError('authored blocked-header fixture not reached')
                    time.sleep(.01)
                child=json.loads((case/'server.json').read_text())
                os.kill(process.pid,sig)
            exitcode=process.wait(timeout=remaining(6))
        receipts=list((case/'viewer-session-browser-external').glob('*/attempt.json'))
        assert len(receipts)==1, 'must retain exactly one fresh attempt receipt'
        r=json.loads(receipts[0].read_text())
        assert exitcode==1 and r['state']=='finished' and r['failure'], 'failed/interrupted attempt must publish failure'
        assert r['commands']==[], 'browser workers must never launch in controls'
        if sig is None:
            assert 'Commit app' in r['failure'] and not (case/'server.json').exists(), 'dirty source must fail before server'
        else:
            assert sig in r['interrupt_signals'] and 'AttemptInterrupted' in r['failure'], 'actual signal must remain explicit'
            assert not same_live(child), 'owned fake server must be stopped'
            assert not r['remaining_before_final_kill'] and not r['remaining_after_cleanup'] and r['live_members_after_stop']==0, 'successful cleanup must be explicit'
        captured={'case':name,'passed':True,'exit_code':exitcode,'attempt_state':r['state'],'interrupt_signals':r['interrupt_signals'],'receipt_sha256':hashlib.sha256(receipts[0].read_bytes()).hexdigest(),'child_live':same_live(child)}
    except Exception as e:
        error=repr(e); captured={'case':name,'passed':False,'error':error}
    finally:
        # Independent authored harness cleanup must not strand a failed supervisor fixture.
        if child is None and (case/'server.json').exists():
            child=json.loads((case/'server.json').read_text())
        if process is not None:
            kill_owned(parent)
            try: process.wait(timeout=1)
            except subprocess.TimeoutExpired: pass
        kill_owned(child)
        for _ in range(20):
            reap()
            if not same_live(child): break
            time.sleep(.01)
        captured['child_live_after_harness_cleanup']=same_live(child)
        STATE['cases'].append(captured); save()
    if error: raise AssertionError(error)

try:
    assert hashlib.sha256(TARGET.read_bytes()).hexdigest()==EXPECTED, 'reviewed source changed'
    assert ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)==0
    run_case('dirty-source')
    run_case('sigterm-blocked-headers', signal.SIGTERM)
    run_case('sigint-blocked-headers', signal.SIGINT)
    STATE['state']='passed'
except Exception as error:
    STATE.update(state='failed',error=repr(error))
STATE['elapsed_s']=time.monotonic()-START; save(); print(json.dumps({'receipt':str(OUT/'receipt.json'),'sha256':hashlib.sha256((OUT/'receipt.json').read_bytes()).hexdigest(),'state':STATE['state'],'cases':STATE['cases'],'elapsed_s':STATE['elapsed_s']}))
raise SystemExit(0 if STATE['state']=='passed' else 1)
