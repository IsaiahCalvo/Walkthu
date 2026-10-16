#!/usr/bin/env python3
"""Separately leased tiny managed-repository TLS preflight; no Gradle or compiler."""
import hashlib,json,os,pathlib,signal,socket,ssl,sys,time,uuid
sys.dont_write_bytecode=True
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/walkthu-android-stage-b/transport-preflight')/str(uuid.uuid4());ROOT.mkdir(parents=True)
start=time.monotonic();deadline=start+20;relay=None
receipt={'state':'pending','scope':'three public official repository metadata requests through inherited managed proxy; no Gradle/compiler','execution_cap_s':20,'cleanup_cap_s':7,'requests':[]}
def save():
 p=ROOT/'receipt.tmp';p.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(p,ROOT/'receipt.json')
def left():
 value=deadline-time.monotonic()
 if value<=0:raise TimeoutError('preflight deadline')
 return min(5,value)
def interrupted(signum,frame):raise TimeoutError('preflight interrupted/deadline')
save();signal.signal(signal.SIGALRM,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.setitimer(signal.ITIMER_REAL,20)
try:
 expected=sys.argv[1] if len(sys.argv)==2 else None;raw=(HERE/'source-freeze-b0.json').read_bytes()
 if expected is None or hashlib.sha256(raw).hexdigest()!=expected:raise RuntimeError('caller-pinned freeze required')
 frozen=json.loads(raw)
 for row in frozen['inputs']:
  left()
  if hashlib.sha256(pathlib.Path(row['path']).read_bytes()).hexdigest()!=row['sha256']:raise RuntimeError('source mismatch')
 receipt['source_freeze_sha256']=expected;receipt['verified_inputs']=len(frozen['inputs'])
 from transport import Transport
 relay=Transport(524288);port=relay.start()
 requests=[('repo.maven.apache.org','/maven2/org/jetbrains/kotlin/kotlin-stdlib/2.1.20/kotlin-stdlib-2.1.20.pom'),('plugins.gradle.org','/m2/org/gradle/toolchains/foojay-resolver-convention/org.gradle.toolchains.foojay-resolver-convention.gradle.plugin/0.5.0/org.gradle.toolchains.foojay-resolver-convention.gradle.plugin-0.5.0.pom'),('dl.google.com','/dl/android/maven2/com/android/tools/build/gradle/8.12.0/gradle-8.12.0.pom')]
 for host,path in requests:
  record={'host':host,'path':path,'state':'pending'};receipt['requests'].append(record);save()
  with socket.create_connection(('127.0.0.1',port),timeout=left()) as tunnel:
   tunnel.settimeout(left());tunnel.sendall(('CONNECT '+host+':443 HTTP/1.1\r\nHost: '+host+':443\r\n\r\n').encode());response=b''
   while not response.endswith(b'\r\n\r\n'):
    tunnel.settimeout(left());chunk=tunnel.recv(1)
    if not chunk:raise RuntimeError('relay CONNECT closed')
    response+=chunk
    if len(response)>8192:raise RuntimeError('relay response cap')
   if not response.startswith(b'HTTP/1.1 200 '):raise RuntimeError('relay CONNECT rejected')
   tunnel.settimeout(left())
   with ssl.create_default_context().wrap_socket(tunnel,server_hostname=host) as tls:
    tls.sendall(('GET '+path+' HTTP/1.1\r\nHost: '+host+'\r\nConnection: close\r\nAccept-Encoding: identity\r\n\r\n').encode());data=b''
    while True:
     tls.settimeout(left());chunk=tls.recv(min(16384,131073-len(data)))
     if not chunk:break
     data+=chunk
     if len(data)>131072:raise RuntimeError('response cap')
  line=data.split(b'\r\n',1)[0].split(b' ');status=int(line[1]) if len(line)>1 and line[1].isdigit() else None
  record.update(state='received',status=status,response_bytes=len(data),response_sha256=hashlib.sha256(data).hexdigest());save()
  if status!=200:raise RuntimeError('official metadata status not200; no automatic redirects/retries')
 receipt.update(state='passed',exit_code=0)
except BaseException as error:receipt.update(state='failed',exit_code=1,error_class=type(error).__name__,error_code='preflight-failed-no-retry')
finally:
 signal.setitimer(signal.ITIMER_REAL,0);signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN);receipt['execution_elapsed_s']=time.monotonic()-start;cleanup=time.monotonic()
 if relay:
  try:receipt['transport']=relay.close()
  except BaseException:receipt.update(state='failed',exit_code=1,cleanup_error='relay-close-failed')
 receipt['cleanup_elapsed_s']=time.monotonic()-cleanup;receipt['total_elapsed_s']=time.monotonic()-start
 transport=receipt.get('transport',{})
 if receipt['execution_elapsed_s']>20 or receipt['cleanup_elapsed_s']>7 or transport.get('admitted_handlers',0) or transport.get('active_connections') or transport.get('pending_handlers') or transport.get('pending_accepted_connections') or transport.get('accept_thread_alive') or transport.get('budget_exhausted') or (receipt['state']=='passed' and transport.get('tls_bytes_read_both_directions',0)==0):receipt.update(state='failed',exit_code=1,bounds_failed=True)
 save()
print(ROOT/'receipt.json');raise SystemExit(receipt['exit_code'])
