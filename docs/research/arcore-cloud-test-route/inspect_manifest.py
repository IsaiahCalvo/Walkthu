"""Original MIT. Decode ONLY the pinned public service manifest metadata, no APK execution."""
import hashlib,json,struct,sys
from pathlib import Path
EXPECTED='37dd8c9c81ebc9ef9cd1475bf3a47fcd1757e48740c81911b536f253e66f443a'
def inspect(path):
 source=Path(path)
 if source.is_symlink()or not source.is_file()or source.stat().st_size!=24768:raise ValueError('bounded-public-metadata-file')
 data=source.read_bytes()
 if len(data)!=24768 or hashlib.sha256(data).hexdigest()!=EXPECTED:raise ValueError('exact-public-manifest-required')
 u16=lambda p:struct.unpack_from('<H',data,p)[0]
 u32=lambda p:struct.unpack_from('<I',data,p)[0]
 if u16(0)!=3 or u32(4)!=len(data):raise ValueError('binary-XML-header')
 pool=[];stack=[];selected=[];components={};position=u16(2)
 while position<len(data):
  kind,header,size=struct.unpack_from('<HHI',data,position)
  if header<8 or size<header or position+size>len(data):raise ValueError('bounded-chunk')
  if kind==1:
   count,styles,flags,start,_=struct.unpack_from('<5I',data,position+8)
   if count>4096 or header<28 or header+4*(count+styles)>size:raise ValueError('string-pool-bounds')
   def length8(p):
    x=data[p];return ((x&127)*256+data[p+1],p+2)if x&128 else(x,p+1)
   def length16(p):
    x=u16(p);return ((x&32767)*65536+u16(p+2),p+4)if x&32768 else(x,p+2)
   for n in range(count):
    p=position+start+u32(position+header+4*n)
    if flags&256:
     _,p=length8(p);length,p=length8(p);end=p+length
     if end>=position+size or data[end]!=0:raise ValueError('utf8-string-bounds')
     pool.append(data[p:end].decode('utf-8'))
    else:
     length,p=length16(p);end=p+2*length
     if end+2>position+size or data[end:end+2]!=b'\0\0':raise ValueError('utf16-string-bounds')
     pool.append(data[p:end].decode('utf-16-le'))
  elif kind==0x102:
   ext=position+header;tag=pool[u32(ext+4)];start,attrsize,count=struct.unpack_from('<3H',data,ext+8)
   if attrsize!=20 or count>128 or ext+start+count*attrsize>position+size:raise ValueError('attribute-bounds')
   attrs={}
   for n in range(count):
    p=ext+start+n*attrsize;ns,name,raw=struct.unpack_from('<3I',data,p);value_size,zero,value_type,value=struct.unpack_from('<HBBI',data,p+12)
    if value_size!=8 or zero!=0:raise ValueError('typed-value')
    name=pool[name]
    if raw!=0xffffffff:decoded=pool[raw]
    elif value_type==3:decoded=pool[value]
    elif value_type==0x12:decoded=bool(value)
    elif value_type in[0x10,0x11]:decoded=value
    else:decoded={'androidValueType':value_type,'unresolvedData':f'0x{value:08x}'}
    attrs[('android:'if ns!=0xffffffff else'')+name]=decoded
   stack.append(tag);components[tag]=components.get(tag,0)+1
   if tag in['manifest','uses-sdk','uses-permission','uses-permission-sdk-23','uses-feature','uses-library','uses-native-library','uses-split']or tag=='meta-data'and len(stack)==3 or tag=='package'and stack[-2:-1]==['queries']:
    selected.append({'path':'/'.join(stack),'attributes':attrs})
  elif kind==0x103:
   tag=pool[u32(position+header+4)]
   if not stack or stack.pop()!=tag:raise ValueError('balanced-XML')
  position+=size
 if position!=len(data)or stack:raise ValueError('complete-XML')
 return {'manifest_sha256':EXPECTED,'bytes':len(data),'string_count':len(pool),'element_counts':components,'selected_manifest_metadata':selected,'resource_references_not_resolved':True,'declared_permissions_are_not_proof_of_runtime_need_or_grant':True,'service_not_installed_or_executed':True}
if __name__=='__main__':
 result=inspect(sys.argv[1]);Path(sys.argv[2]).write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
