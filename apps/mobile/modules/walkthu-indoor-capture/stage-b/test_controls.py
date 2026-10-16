"""Authored tiny archive/transport controls; no SDK/compiler/official network."""
import io,pathlib,socket,tarfile,tempfile,time,unittest,zipfile
from safe_extract import extract
from transport import Meter,Transport,Upstream,readable_sources
from unittest import mock

class Extraction(unittest.TestCase):
 def tar(self,root,members):
  archive=root/'fixture.tar.gz'
  with tarfile.open(archive,'w:gz') as out:
   for name,kind,body in members:
    item=tarfile.TarInfo(name)
    if kind=='file':item.size=len(body);out.addfile(item,io.BytesIO(body))
    else:item.type=tarfile.SYMTYPE;item.linkname=body;out.addfile(item)
  return archive
 def test_internal_legal_link_and_bytes(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);archive=self.tar(root,[('jdk/legal/base/LICENSE','file',b'original notice'),('jdk/legal/other/LICENSE','link','../base/LICENSE')])
   result=extract(archive,root/'out',100)
   self.assertEqual((root/'out/jdk/legal/other/LICENSE').read_bytes(),b'original notice');self.assertEqual(result['symlinks'],1)
 def test_escape_and_cycle_fail_before_output(self):
  for members in [[('../escape','file',b'x')],[('jdk/link','link','../../escape')],[('jdk/a','link','b'),('jdk/b','link','a')],[('jdk/a','link','missing')],[('root/d/alias','link','..'),('root/link','link','d/alias/../../outside'),('root/outside','file',b'x')]]:
   with self.subTest(members=members),tempfile.TemporaryDirectory() as temporary:
    root=pathlib.Path(temporary);archive=self.tar(root,members)
    with self.assertRaises(ValueError):extract(archive,root/'out',100)
    self.assertFalse((root/'out').exists())
 def test_zip_size_and_existing_destination(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);archive=root/'fixture.zip'
   with zipfile.ZipFile(archive,'w') as out:out.writestr('tool/data',b'12345')
   with self.assertRaises(ValueError):extract(archive,root/'too-small',4)
   self.assertFalse((root/'too-small').exists())
   (root/'existing').mkdir()
   with self.assertRaises(ValueError):extract(archive,root/'existing')
 def test_link_parent_rejected(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);archive=self.tar(root,[('tool/target/file','file',b'x'),('tool/link','link','target'),('tool/link/extra','file',b'x')])
   with self.assertRaises(ValueError):extract(archive,root/'out')

class Relay(unittest.TestCase):
 def test_connection_bound_is_explicit_and_finite(self):
  for invalid in [0,33,True,1.5]:
   with self.subTest(invalid=invalid),self.assertRaises(ValueError):Meter(32,invalid)
  self.assertEqual(Meter(32,1).snapshot()['configured_connection_bound'],1)
 def test_thirty_two_admissions_reject_thirty_third_without_external_traffic(self):
  transport=Transport(32,max_connections=32);port=transport.start();clients=[]
  try:
   for _ in range(32):
    client=socket.create_connection(('127.0.0.1',port),timeout=2);client.sendall(b'CONNECT ');clients.append(client)
   deadline=time.monotonic()+2
   while transport.meter.snapshot()['admitted_handlers']<32 and time.monotonic()<deadline:time.sleep(.005)
   self.assertEqual(transport.meter.snapshot()['admitted_handlers'],32)
   with socket.create_connection(('127.0.0.1',port),timeout=2) as extra:
    extra.settimeout(2);self.assertIn(b'503',extra.recv(256))
  finally:
   for client in clients:client.close()
   result=transport.close()
  self.assertEqual(result['configured_connection_bound'],32);self.assertEqual(result['peak_admitted_handlers'],32);self.assertEqual(result['admitted_handlers'],0);self.assertEqual(result['pending_handlers'],0);self.assertEqual(result['connections'],0);self.assertEqual(result['tls_bytes_read_both_directions'],0);self.assertEqual(result['errors']['connection-cap'],1)

 def test_two_direction_budget_is_atomic(self):
  meter=Meter(6)
  a,b=socket.socketpair();c,d=socket.socketpair()
  try:
   a.sendall(b'1234');self.assertTrue(meter.forward(b,c));self.assertEqual(d.recv(4),b'1234')
   d.sendall(b'5678');self.assertTrue(meter.forward(c,b));self.assertEqual(a.recv(2),b'56')
   self.assertFalse(meter.forward(c,b));self.assertEqual(meter.snapshot()['tls_bytes_read_both_directions'],6);self.assertTrue(meter.exhausted)
  finally:
   for sock in [a,b,c,d]:sock.close()
 def test_official_allowlist_denies_other_hosts_without_connect(self):
  transport=Transport(32);port=transport.start()
  try:
   with socket.create_connection(('127.0.0.1',port),timeout=2) as client:
    client.sendall(b'CONNECT example.com:443 HTTP/1.1\r\n\r\n');self.assertIn(b'403',client.recv(256))
  finally:result=transport.close()
  self.assertEqual(result['connections'],0);self.assertEqual(result['active_connections'],0);self.assertEqual(result['tls_bytes_read_both_directions'],0)


class UpstreamContract(unittest.TestCase):
 def test_exact_official_react_native_redirect_host_only(self):
  remote=mock.Mock();remote.recv.side_effect=[bytes([c]) for c in b'HTTP/1.1 200 OK\r\n\r\n']
  with mock.patch('transport.urllib.request.getproxies',return_value={'https':'http://local-proxy.test:8080'}),mock.patch('transport.socket.create_connection',return_value=remote) as connect:
   upstream=Upstream();self.assertIs(upstream.connect('repo.reactnative.dev'),remote)
   self.assertIn(b'CONNECT repo.reactnative.dev:443',remote.sendall.call_args.args[0])
   for host in ['repo.reactnative.dev.example.com','example.repo.reactnative.dev','reactnative.dev','repo.reactnative.dev.']:
    with self.subTest(host=host),self.assertRaisesRegex(ValueError,'repository-not-allowlisted'):upstream.connect(host)
   self.assertEqual(connect.call_count,1)

 def test_tls_upstream_pending_bytes_do_not_wait_for_fd(self):
  import ssl
  remote=mock.Mock(spec=ssl.SSLSocket);remote.pending.return_value=8;request=object()
  with mock.patch('transport.select.select',return_value=([],[],[])) as select:
   self.assertEqual(readable_sources(request,remote),[remote])
  self.assertEqual(select.call_args.args[-1],0)
 def test_missing_proxy_fails_without_direct_fallback(self):
  with mock.patch('transport.urllib.request.getproxies',return_value={}):
   with self.assertRaisesRegex(ValueError,'managed-proxy-configuration-invalid'):Upstream()
 def test_proxy_connect_keeps_destination_and_credentials_private(self):
  class Remote:
   def __init__(self):self.response=bytearray(b'HTTP/1.1 200 Connection established\r\n\r\n');self.sent=b'';self.closed=False
   def settimeout(self,value):pass
   def sendall(self,value):self.sent+=value
   def recv(self,size):self.assert_size=size;return bytes([self.response.pop(0)]) if self.response else b''
   def close(self):self.closed=True
  remote=Remote()
  with mock.patch('transport.urllib.request.getproxies',return_value={'https':'http://authored-user:authored-password@local-proxy.test:8080'}),mock.patch('transport.socket.create_connection',return_value=remote) as connect:
   upstream=Upstream();result=upstream.connect('repo.maven.apache.org')
  self.assertIs(result,remote);self.assertEqual(connect.call_args.args[0],('local-proxy.test',8080));self.assertIn(b'CONNECT repo.maven.apache.org:443',remote.sent);self.assertIn(b'Proxy-Authorization: Basic ',remote.sent)
  self.assertNotIn('authored-password',str(upstream.context));self.assertNotIn('authored-user',str(upstream.context));self.assertNotIn('local-proxy.test',str(upstream.context));self.assertEqual(remote.assert_size,1)
 def test_upstream_rejection_is_sanitized_and_closed(self):
  remote=mock.Mock();remote.recv.side_effect=[bytes([c]) for c in b'HTTP/1.1 403 secret-authored-detail\r\n\r\n']
  with mock.patch('transport.urllib.request.getproxies',return_value={'https':'http://local-proxy.test:8080'}),mock.patch('transport.socket.create_connection',return_value=remote):
   with self.assertRaisesRegex(OSError,'^managed-upstream-connect-failed$'):Upstream().connect('dl.google.com')
  remote.close.assert_called_once()
 def test_tls_proxy_preserves_default_verification(self):
  remote=mock.Mock();wrapped=mock.Mock();wrapped.recv.side_effect=[bytes([c]) for c in b'HTTP/1.1 200 OK\r\n\r\n'];context=mock.Mock();context.wrap_socket.return_value=wrapped
  with mock.patch('transport.urllib.request.getproxies',return_value={'https':'https://local-proxy.test:443'}),mock.patch('transport.socket.create_connection',return_value=remote),mock.patch('transport.ssl.create_default_context',return_value=context):
   result=Upstream().connect('dl.google.com')
  self.assertIs(result,wrapped);context.wrap_socket.assert_called_once_with(remote,server_hostname='local-proxy.test')

if __name__=='__main__':unittest.main()
