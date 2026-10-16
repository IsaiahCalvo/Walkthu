"""Original bounded loopback CONNECT relay; no TLS interception or certificate changes."""
import select,socket,socketserver,threading,time

OFFICIAL_HOSTS=frozenset({'repo.maven.apache.org','repo1.maven.org','dl.google.com','maven.google.com','plugins.gradle.org','plugins-artifacts.gradle.org','repo.gradle.org'})

class Meter:
 def __init__(self,limit=1073741824):
  if not isinstance(limit,int) or not 1<=limit<=1073741824:raise ValueError('TLS limit')
  self.limit=limit;self.total=0;self.exhausted=False;self.lock=threading.Lock();self.active=set();self.hosts={};self.errors={};self.connections=0;self.stopping=threading.Event()
 def error(self,reason):
  with self.lock:self.errors[reason]=self.errors.get(reason,0)+1
 def snapshot(self):
  with self.lock:return {'tls_bytes_read_both_directions':self.total,'limit':self.limit,'budget_exhausted':self.exhausted,'active_connections':len(self.active),'connections':self.connections,'hosts':dict(self.hosts),'errors':dict(self.errors),'measurement':'application socket TLS bytes in both directions; CONNECT headers excluded; not a packet-level wire counter'}
 def forward(self,source,target):
  # Only called after select indicates data; each source socket has one handler reader.
  with self.lock:
   remaining=self.limit-self.total
   if remaining<=0:self.exhausted=True;return False
   data=source.recv(min(65536,remaining))
   if not data:return False
   self.total+=len(data)
  target.sendall(data)
  return True

class Handler(socketserver.BaseRequestHandler):
 def handle(self):
  server=self.server;meter=server.meter
  remote=None
  try:
   self.request.settimeout(3);header=b''
   while b'\r\n\r\n' not in header:
    chunk=self.request.recv(1)
    if not chunk:raise ValueError('incomplete-header')
    header+=chunk
    if len(header)>8192:raise ValueError('header-cap')
   head=header[:-4]
   parts=head.split(b'\r\n',1)[0].decode('ascii').split(' ')
   if len(parts)!=3 or parts[0]!='CONNECT' or parts[2] not in ['HTTP/1.1','HTTP/1.0']:raise ValueError('CONNECT-required')
   target=parts[1].lower()
   if target.count(':')!=1:raise ValueError('target')
   host,port=target.split(':')
   if host not in OFFICIAL_HOSTS or port!='443':raise ValueError('repository-not-allowlisted')
   with meter.lock:
    if meter.stopping.is_set() or meter.exhausted:raise ValueError('transport-stopped')
    meter.connections+=1;meter.hosts[host]=meter.hosts.get(host,0)+1
   remote=socket.create_connection((host,443),timeout=5);remote.settimeout(3)
   if meter.stopping.is_set():return
   with meter.lock:meter.active.add((self.request,remote))
   self.request.sendall(b'HTTP/1.1 200 Connection Established\r\n\r\n')
   started=time.monotonic()
   while not meter.stopping.is_set() and time.monotonic()-started<300:
    readable,_,_=select.select([self.request,remote],[],[],0.5)
    for source in readable:
     if not meter.forward(source,remote if source is self.request else self.request):return
  except (ValueError,UnicodeError) as error:
   meter.error(str(error) if isinstance(error,ValueError) else 'invalid-header-encoding')
   try:self.request.sendall(b'HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
   except OSError:pass
  except (OSError,TimeoutError):meter.error('socket-closed-or-timeout')
  finally:
   if remote is not None:
    with meter.lock:meter.active.discard((self.request,remote))
    remote.close()

class Server(socketserver.ThreadingTCPServer):
 allow_reuse_address=False
 daemon_threads=True
 block_on_close=False
 def __init__(self,meter):
  self.meter=meter;self.permits=threading.BoundedSemaphore(4)
  self.guard=threading.Lock();self.requests=set();self.handlers=set()
  super().__init__(('127.0.0.1',0),Handler)
 def process_request(self,request,address):
  if not self.permits.acquire(blocking=False):
   self.meter.error('connection-cap')
   try:
    request.settimeout(0.5);request.sendall(b'HTTP/1.1 503 Busy\r\nConnection: close\r\n\r\n')
   except OSError:pass
   self.close_request(request);return
  with self.guard:self.requests.add(request)
  try:super().process_request(request,address)
  except BaseException:
   with self.guard:self.requests.discard(request)
   self.permits.release();self.close_request(request);raise
 def process_request_thread(self,request,address):
  thread=threading.current_thread()
  with self.guard:self.handlers.add(thread)
  try:super().process_request_thread(request,address)
  finally:
   with self.guard:self.handlers.discard(thread);self.requests.discard(request)
   self.permits.release()

class Transport:
 def __init__(self,limit=1073741824):
  self.meter=Meter(limit);self.server=Server(self.meter)
  self.thread=threading.Thread(target=self.server.serve_forever,kwargs={'poll_interval':0.1},daemon=True);self.started=False
 def start(self):self.thread.start();self.started=True;return self.server.server_address[1]
 def close(self):
  self.meter.stopping.set()
  if self.started and self.thread.is_alive():self.server.shutdown()
  with self.server.guard:requests=list(self.server.requests)
  with self.meter.lock:pairs=list(self.meter.active)
  sockets=set(requests)
  for pair in pairs:sockets.update(pair)
  for sock in sockets:
   try:sock.shutdown(socket.SHUT_RDWR)
   except OSError:pass
   sock.close()
  self.server.server_close();self.thread.join(timeout=1)
  deadline=time.monotonic()+6
  while time.monotonic()<deadline:
   with self.server.guard:handlers=list(self.server.handlers);pending=len(self.server.requests)
   if not handlers and pending==0:break
   for thread in handlers:thread.join(timeout=0.1)
   if not handlers:time.sleep(0.05)
  result=self.meter.snapshot()
  with self.server.guard:result['pending_handlers']=len(self.server.handlers);result['pending_accepted_connections']=len(self.server.requests)
  result['accept_thread_alive']=self.thread.is_alive()
  return result
