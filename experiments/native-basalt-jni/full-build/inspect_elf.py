"""MIT. Inspect actual ELF64 bytes; does not load or execute the target."""
import argparse,hashlib,json,struct
from pathlib import Path
PUBLIC={'wb_create','wb_submit','wb_pump','wb_close','wb_creation','wb_reject'}|{'Java_org_walkthu_nativebasalt_NativeBatch_'+v for v in ['create','submit','pump','close','creation']}
def inspect(path,platform):
 b=path.read_bytes()
 if len(b)<64 or len(b)>128*1024**2 or b[:6]!=b'\x7fELF\x02\x01':raise ValueError('bounded-ELF64-little-endian-required')
 h=struct.unpack_from('<16sHHIQQQIHHHHHH',b)
 _,kind,machine,_,entry,poff,soff,_,eh,pe,pn,se,sn,strings=h
 if machine!=62 or kind not in ([3] if platform=='android' else [2,3]):raise ValueError('actual-platform-ELF-machine-type')
 def span(offset,length):
  if offset<0 or length<0 or offset+length>len(b):raise ValueError('ELF-section-out-of-bounds')
  return b[offset:offset+length]
 if pe!=56 or se!=64 or pn>512 or sn>65535:raise ValueError('ELF-table-shape')
 span(poff,pe*pn);span(soff,se*sn)
 ph=[struct.unpack_from('<IIQQQQQQ',b,poff+i*pe)for i in range(pn)]
 sh=[struct.unpack_from('<IIQQQQIIQQ',b,soff+i*se)for i in range(sn)]
 def text(table,index):
  if index>=len(table):raise ValueError('ELF-string-index')
  end=table.find(b'\0',index)
  if end<0:raise ValueError('ELF-string-unclosed')
  return table[index:end].decode('ascii')
 needed=[];defined=[];undefined=[]
 for s in sh:
  if s[1] not in [6,11]:continue
  if s[6]>=len(sh):raise ValueError('ELF-string-link')
  st=sh[s[6]];table=span(st[4],st[5]);data=span(s[4],s[5])
  if s[1]==6:
   if s[9]!=16 or len(data)%16:raise ValueError('ELF-dynamic-shape')
   for at in range(0,len(data),16):
    tag,value=struct.unpack_from('<qQ',data,at)
    if tag==1:needed.append(text(table,value))
  else:
   if s[9]!=24 or len(data)%24:raise ValueError('ELF-dynsym-shape')
   for at in range(0,len(data),24):
    name,info,other,index,value,size=struct.unpack_from('<IBBHQQ',data,at)
    if name==0 or info>>4 not in [1,2] or other&3 not in [0,3]:continue
    symbol=text(table,name)
    if index==0:undefined.append(symbol)
    elif symbol!='WB_NATIVE_1':defined.append(symbol)
 if platform=='android':
  if set(defined)!=PUBLIC or len(defined)!=len(PUBLIC):raise ValueError('actual-export-whitelist-mismatch')
  if not set(needed)<={'libc++_shared.so','libc.so','libm.so','libdl.so','liblog.so'}:raise ValueError('unexpected-Android-dynamic-dependency')
  if any(p[7]<16384 for p in ph if p[0]==1):raise ValueError('Android-load-segment-page-alignment')
 if not any(p[0]==7 and p[6]>0 for p in ph):raise ValueError('actual-TLS-segment-required')
 return {'schema':'walkthu-native-basalt-ELF-inspection/v1','platform':platform,'artifact_sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b),'elf_type':kind,'machine':machine,'needed':sorted(needed),'defined_dynamic_symbols':sorted(defined),'undefined_dynamic_symbols':sorted(undefined),'has_TLS_segment':True,'loaded':False,'Android_executed':False,'native_qualified':False}
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--platform',choices=['android','gnu-host'],required=True);p.add_argument('elf',type=Path);a=p.parse_args();print(json.dumps(inspect(a.elf,a.platform),indent=2))
