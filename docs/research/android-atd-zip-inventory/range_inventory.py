# Original MIT. Metadata only: strict official HTTPS Range, never a full response fallback.
import urllib.request,urllib.parse,json,struct,hashlib,zlib,time
from pathlib import Path
OUT=Path(__file__).resolve().parent
URL='https://dl.google.com/android/repository/sys-img/aosp_atd/x86_64-35_r01.zip'
SIZE=690340274
CAP=2*1024*1024
result={'state':'pending','url':URL,'publisher_archive_bytes':SIZE,'publisher_archive_sha1':'e150a7d402da4248f2901989dc856a9caf42a35d','publisher_archive_sha1_verified':False,'body_cap_bytes':CAP,'observed_range_body_bytes':0,'requests':[],'members':[],'scope':'HTTP Range metadata/header reads only; no image extraction/install/runtime; body bytes not TLS wire bytes'}
start=time.monotonic()
def save():(OUT/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
def get(a,b,label):
 n=b-a+1
 if a<0 or b>=SIZE or n<1 or result['observed_range_body_bytes']+n+1>CAP:raise ValueError('range-budget-or-bounds')
 row={'label':label,'start':a,'end':b,'requested_bytes':n,'state':'pending'};result['requests'].append(row);save()
 req=urllib.request.Request(URL,headers={'Range':f'bytes={a}-{b}','Accept-Encoding':'identity','User-Agent':'Walkthu-source-metadata/1'})
 with urllib.request.urlopen(req,timeout=20) as response:
  row.update(status=response.status,final_url=response.url,content_range=response.headers.get('Content-Range'),content_length=response.headers.get('Content-Length'),etag=response.headers.get('ETag'),last_modified=response.headers.get('Last-Modified'))
  if response.status!=206:row['state']='refused-before-body';save();raise ValueError('strict-range-206-required-no-full-fallback')
  if response.url!=URL or response.headers.get('Content-Range')!=f'bytes {a}-{b}/{SIZE}' or response.headers.get('Content-Encoding','identity')!='identity' or int(response.headers.get('Content-Length','-1'))!=n:row['state']='refused-before-body';save();raise ValueError('range-response-identity-or-length')
  data=response.read(n+1);result['observed_range_body_bytes']+=len(data)
  row.update(actual_body_bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
  if len(data)!=n:row['state']='failed';save();raise ValueError('range-body-length')
 row['state']='passed';save();return data
try:
 save();tail_start=SIZE-65557;tail=get(tail_start,SIZE-1,'eocd-tail')
 i=tail.rfind(b'PK\x05\x06')
 if i<0:raise ValueError('eocd-missing')
 _,disk,cd_disk,on_disk,count,cd_size,cd_offset,comment=struct.unpack_from('<4s4H2IH',tail,i)
 if disk or cd_disk or on_disk!=count or count==65535 or cd_size==0xffffffff or cd_offset==0xffffffff:raise ValueError('multi-disk-or-zip64-not-admitted')
 if i+22+comment!=len(tail) or cd_offset+cd_size>tail_start+i or count>128:raise ValueError('eocd-bounds-or-member-cap')
 cd=tail[cd_offset-tail_start:cd_offset-tail_start+cd_size] if cd_offset>=tail_start else get(cd_offset,cd_offset+cd_size-1,'central-directory')
 result['central_directory']={'entries':count,'bytes':cd_size,'offset':cd_offset,'sha256':hashlib.sha256(cd).hexdigest(),'zip_comment_bytes':comment};offset=0;seen=set()
 for ordinal in range(count):
  fields=struct.unpack_from('<4s6H3I5H2I',cd,offset)
  signature,made,needed,flags,method,mt,md,crc,cs,us,nl,xl,cl,ds,ia,ea,lo=fields
  if signature!=b'PK\x01\x02' or ds or flags&1 or method not in[0,8] or max(cs,us,lo)==0xffffffff:raise ValueError('central-directory-entry-unsupported')
  name=cd[offset+46:offset+46+nl].decode('utf-8'if flags&2048 else'cp437')
  if name in seen or name.startswith('/')or'..'in name.split('/')or'\\'in name or (ea>>16)&0o170000==0o120000:raise ValueError('unsafe-or-duplicate-member')
  seen.add(name);result['members'].append({'ordinal':ordinal,'name':name,'method':method,'flags':flags,'compressed_bytes':cs,'uncompressed_bytes':us,'crc32':f'{crc:08x}','local_header_offset':lo,'external_attributes':ea});offset+=46+nl+xl+cl
 if offset!=len(cd):raise ValueError('central-directory-end')
 result['totals']={'compressed_member_bytes':sum(x['compressed_bytes']for x in result['members']),'uncompressed_zip_member_bytes':sum(x['uncompressed_bytes']for x in result['members']),'allocated_extracted_disk_bytes':None,'boot_ram_bytes':None}
 def local(entry):
  lo=entry['local_header_offset'];header=get(lo,lo+29,'local-header:'+entry['name']);sig,needed,flags,method,mt,md,crc,cs,us,nl,xl=struct.unpack('<4s5H3I2H',header)
  if sig!=b'PK\x03\x04'or method!=entry['method']or flags!=entry['flags']or nl>4096 or xl>65535:raise ValueError('local-header-mismatch')
  name=get(lo+30,lo+29+nl,'local-name:'+entry['name'])
  if name.decode('utf-8'if flags&2048 else'cp437')!=entry['name']:raise ValueError('local-name-mismatch')
  data=lo+30+nl+xl
  if data+entry['compressed_bytes']>cd_offset:raise ValueError('local-data-bounds')
  entry['data_offset']=data;return data
 for entry in result['members']:
  if entry['name'].endswith('/')or not entry['compressed_bytes']:continue
  suffix=entry['name'].split('/')[-1]
  if suffix in['source.properties','advancedFeatures.ini','build.prop','package.xml'] and entry['uncompressed_bytes']<=65536 and entry['compressed_bytes']<=65536:
   pos=local(entry);body=get(pos,pos+entry['compressed_bytes']-1,'small-metadata:'+entry['name']);d=zlib.decompressobj(-15)if entry['method']==8 else None
   text=d.decompress(body,65537)if d else body
   if len(text)!=entry['uncompressed_bytes']or zlib.crc32(text)&0xffffffff!=int(entry['crc32'],16)or d and not d.eof:raise ValueError('small-metadata-decode-or-crc')
   dest='metadata-'+suffix;(OUT/dest).write_bytes(text);entry['decoded_metadata_file']=dest;entry['decoded_sha256']=hashlib.sha256(text).hexdigest()
  elif suffix.endswith('.img'):
   pos=local(entry);length=min(4096,entry['compressed_bytes']);body=get(pos,pos+length-1,'image-header-prefix:'+entry['name']);d=zlib.decompressobj(-15)if entry['method']==8 else None;decoded=d.decompress(body,64)if d else body[:64]
   info={'decoded_prefix_bytes':len(decoded),'decoded_prefix_hex':decoded.hex(),'whole_member_crc_verified':False}
   if len(decoded)>=28 and struct.unpack_from('<I',decoded)[0]==0xed26ff3a:
    magic,major,minor,fh,ch,blk,blocks,chunks,crc=struct.unpack_from('<I4H4I',decoded);info.update(format='android-sparse',major=major,minor=minor,file_header_bytes=fh,chunk_header_bytes=ch,block_bytes=blk,total_blocks=blocks,total_chunks=chunks,expanded_logical_bytes=blk*blocks,image_checksum=crc)
   else:info['format']='not-android-sparse-magic-in-decoded-prefix'
   entry['image_header']=info
 result['state']='passed'
except Exception as error:result.update(state='failed',error=type(error).__name__+':'+str(error))
finally:result['whole_wall_s']=time.monotonic()-start;save();print(json.dumps({'state':result['state'],'body_bytes':result['observed_range_body_bytes'],'requests':len(result['requests']),'members':len(result['members']),'wall_s':result['whole_wall_s'],'error':result.get('error')}))
raise SystemExit(0 if result['state']=='passed' else 1)
