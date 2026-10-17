# SPDX-License-Identifier: MIT
"""One fresh GNU consumer;21 exact existing GNU objects. No estimator execution."""
import hashlib,json,os,shlex,struct,subprocess,time
from pathlib import Path
M=1024**2
def identity(p):
 p=Path(p);h=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(M),b''):h.update(b);n+=len(b)
 return {'bytes':n,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def deps(p,cwd):
 b=Path(p).read_text().replace('\\\n',' ')
 if ':'not in b:raise ValueError('actual-primary-depfile-required')
 return sorted({str((Path(v)if Path(v).is_absolute()else Path(cwd)/v).resolve())for v in shlex.split(b.split(':',1)[1].splitlines()[0])})
def build(p,out):
 r={'schema':'walkthu-GNU-single-consumer-metadata-cap-build/v1','status':'pending','commands':[],'source_pre_guard':False,'source_post_guard':False,'reused_GNU_objects':21,'new_GNU_TUs':1,'math_TUs_compiled':0,'JNI_compiled':False,'NDK_or_WASM_objects_reused':False,'estimator_executed':False,'Android_executed':False,'native_qualified':False,'physical_accuracy':None}
 def save():(out/'build-evidence.json').write_text(json.dumps(r,indent=2)+'\n')
 def verify(path,pin):
  if identity(path)!={k:pin[k]for k in ['bytes','sha256','realpath']}:raise ValueError('actual-source-body-or-alias-drift:'+path)
 def guard():
  for path,pin in p['pins'].items():verify(path,pin)
 def command(name,argv,cap):
  row={'name':name,'argv':argv,'status':'started','actual_exit':None};r['commands'].append(row);save();at=time.monotonic()
  with(out/(name+'.txt')).open('xb')as f:
   child=subprocess.Popen(argv,cwd=out,stdout=f,stderr=subprocess.STDOUT);row['pid']=child.pid;save()
   try:code=child.wait(timeout=cap)
   finally:
    row['completion_observed_wall_s']=time.monotonic()-at
    if child.poll()is not None:row['actual_exit']=child.returncode
    save()
  if code!=0 or row['completion_observed_wall_s']>=cap:raise ValueError('compiler-command-failed-or-late:'+name)
  row['status']='passed';save()
 try:
  save();guard();r['source_pre_guard']=True
  original=Path(p['canonical_source']).read_bytes();current=Path(p['consumer_source']).read_bytes();needle=b'file(provenance.at("evidence"),65536);'
  if original.count(needle)!=1 or current!=original.replace(needle,b'file(provenance.at("evidence"),1024*1024);'):raise ValueError('sole-metadata-cap-source-delta-required')
  r['source_delta']='only-opaque-derivation-document-cap-65536-to1048576'
  command('preflight',p['preflight_argv'],30);observed=deps(out/'consumer.pre.d',out)
  expected=set(p['expected_preflight_paths'])
  if set(observed)!=expected:raise ValueError('consumer-preflight-closure-differs-from-frozen-one-source-replacement')
  for path in observed:verify(path,p['pins'][path])
  command('compile',p['compile_argv'],90)
  if deps(out/'consumer.o.d',out)!=observed:raise ValueError('actual-compile-depfile-differs')
  for path in observed:verify(path,p['pins'][path])
  r['fresh_consumer_object']=identity(out/'consumer.o');r['actual_preflight_paths']=observed;r['actual_depfile']=identity(out/'consumer.o.d')
  command('link',p['link_argv'],30);trace={};order=[];new=str(out/'consumer.o')
  for line in(out/'link.txt').read_text().splitlines():
   value=line.strip()
   if not value or any(c.isspace()for c in value):continue
   path=Path(value.split('(',1)[0]);path=path if path.is_absolute()else out/path
   if not path.is_file():continue
   key=str(path.resolve());pin=r['fresh_consumer_object']if key==new else p['link_input_pins'].get(key)
   if pin is None:raise ValueError('unadmitted-actual-link-input')
   verify(key,pin);trace[key]=pin
   if key in p['ordered_objects']:order.append(key)
  if order!=p['ordered_objects']:raise ValueError('actual22-object-order-differs')
  elf=out/'walkthu_front_witness'
  if any(path!=str(elf)and path not in trace for path in deps(out/'link.d',out)):raise ValueError('unaccounted-link-dependency')
  with elf.open('rb')as f:header=f.read(64)
  if len(header)!=64 or header[:7]!=b'\x7fELF\x02\x01\x01'or struct.unpack_from('<H',header,18)[0]!=62 or struct.unpack_from('<H',header,16)[0]not in[2,3]:raise ValueError('GNU-x86-64-ELF-required')
  guard();r.update(status='passed',source_post_guard=True,ELF=identity(elf),actual_link_inputs=trace,actual_link_order=order,actual_link_depfile=identity(out/'link.d'))
  return r
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e)[:350]);raise
 finally:save()
