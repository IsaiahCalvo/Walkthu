"""MIT. Inspect actual ELF64 bytes; does not load or execute the target."""
import argparse,hashlib,json,struct
from pathlib import Path
PUBLIC={'wb2_create','wb2_submit','wb2_pump','wb2_close','wb2_creation','wb2_reject'}|{'Java_org_walkthu_nativebasalt_NativeBatchV2_'+v for v in ['create','submit','pump','close','creation']}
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
 needed=[];defined=[];undefined=[];sonames=[];rpaths=[];runpaths=[];textrel=False;all_symbols=[]
 for s in sh:
  if s[1] not in [6,11]:continue
  if s[6]>=len(sh):raise ValueError('ELF-string-link')
  st=sh[s[6]];table=span(st[4],st[5]);data=span(s[4],s[5])
  if s[1]==6:
   if s[9]!=16 or len(data)%16:raise ValueError('ELF-dynamic-shape')
   for at in range(0,len(data),16):
    tag,value=struct.unpack_from('<qQ',data,at)
    if tag==1:needed.append(text(table,value))
    elif tag==14:sonames.append(text(table,value))
    elif tag==15:rpaths.append(text(table,value))
    elif tag==29:runpaths.append(text(table,value))
    elif tag==22 or tag==30 and value&4:textrel=True
  else:
   if s[9]!=24 or len(data)%24:raise ValueError('ELF-dynsym-shape')
   for at in range(0,len(data),24):
    name,info,other,index,value,size=struct.unpack_from('<IBBHQQ',data,at)
    if name==0 or info>>4 not in [1,2] or other&3 not in [0,3]:continue
    symbol=text(table,name)
    if index==0:undefined.append(symbol)
    elif symbol!='WALKTHU_NATIVE_BATCH_V2':defined.append(symbol)
 if platform=='android':
  if set(defined)!=PUBLIC or len(defined)!=len(PUBLIC):raise ValueError('actual-export-whitelist-mismatch')
  if not set(needed)<={'libc++_shared.so','libc.so','libm.so','libdl.so','liblog.so'}:raise ValueError('unexpected-Android-dynamic-dependency')
  if any(p[7]<16384 for p in ph if p[0]==1):raise ValueError('Android-load-segment-page-alignment')
 has_tls=any(p[0]==7 and p[6]>0 for p in ph)
 # AndroidAPI24 may lower thread_local through compiler emutls. Require the
 # actual reply-storage symbol plus its lowering evidence; never infer runtime
 # isolation from a generic TLS segment elsewhere in libc++.
 for section in sh:
  if section[1]!=2:continue
  table_section=sh[section[6]];table=span(table_section[4],table_section[5]);data=span(section[4],section[5])
  if section[9]!=24 or len(data)%24:raise ValueError('ELF-static-symbol-shape')
  for at in range(0,len(data),24):
   name,info,other,index,value,size=struct.unpack_from('<IBBHQQ',data,at)
   if name:all_symbols.append((text(table,name),info&15,index))
 reply_tls=[name for name,kind,index in all_symbols if index and kind==6 and 'publishReply'in name and 'storage'in name]
 reply_emutls=[name for name,kind,index in all_symbols if index and name.startswith('__emutls_v.')and 'publishReply'in name and 'storage'in name]
 resolver=any(name=='__emutls_get_address'for name,_,_ in all_symbols)or '__emutls_get_address'in undefined
 lowering='native-ELF-TLS'if has_tls and reply_tls else'emulated-TLS-controls-and-resolver'if reply_emutls and resolver else None
 if lowering is None:raise ValueError('actual-reply-storage-TLS-lowering-unproved')
 if platform=='android':
  if sonames!=['libwalkthu_basalt_batch_v2.so']:raise ValueError('exact-native-SONAME-required')
  if len(needed)!=len(set(needed))or 'libc++_shared.so'not in needed or any('/'in v for v in needed):raise ValueError('relative-basename-shared-runtime-required')
  if any(entry not in ['$ORIGIN','${ORIGIN}']for value in rpaths+runpaths for entry in value.split(':')):raise ValueError('nonrelative-dynamic-search-origin')
  if textrel:raise ValueError('text-relocations-not-admitted')
 return {'schema':'walkthu-native-basalt-ELF-inspection/v1','platform':platform,'artifact_sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b),'elf_type':kind,'machine':machine,'needed':sorted(needed),'defined_dynamic_symbols':sorted(defined),'undefined_dynamic_symbols':sorted(undefined),'SONAME':sonames,'RPATH':rpaths,'RUNPATH':runpaths,'relative_dynamic_origin_checked':platform=='android','TEXTREL':textrel,'load_segment_alignment_bytes':[p[7]for p in ph if p[0]==1],'has_TLS_segment':has_tls,'reply_TLS_lowering':lowering,'reply_native_TLS_symbols':reply_tls,'reply_emulated_TLS_controls':reply_emutls,'emutls_resolver_present':resolver,'runtime_thread_isolation_executed':False,'loaded':False,'Android_executed':False,'native_qualified':False}
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--platform',choices=['android','gnu-host'],required=True);p.add_argument('elf',type=Path);a=p.parse_args();print(json.dumps(inspect(a.elf,a.platform),indent=2))
