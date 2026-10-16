# Original MIT. Two small previously located image prefixes; no filesystem extraction.
import json,hashlib,urllib.request,zlib,struct,time
from pathlib import Path
out=Path(__file__).resolve().parent;prior=json.loads((out/'receipt.json').read_text());r={'state':'pending','body_cap_bytes':prior['body_cap_bytes'],'prior_body_bytes':prior['observed_range_body_bytes']+json.loads((out/'filesystem-prefix.json').read_text())['new_body_bytes'],'new_body_bytes':0,'requests':[],'filesystems':[]};t=time.monotonic()
def save():(out/'filesystem-format.json').write_text(json.dumps(r,indent=2)+'\n')
try:
 etags={x['etag']for x in prior['requests']};modified={x['last_modified']for x in prior['requests']}
 if len(etags)!=1 or len(modified)!=1:raise ValueError('prior-range-version-conflict')
 etag=next(iter(etags));r.update(etag=etag,last_modified=next(iter(modified)))
 for name in ['x86_64/system.img','x86_64/vendor.img']:
  e=next(x for x in prior['members']if x['name']==name);a=e['data_offset'];n=min(e['compressed_bytes'],4096);b=a+n-1
  if r['prior_body_bytes']+r['new_body_bytes']+n+1>r['body_cap_bytes']:raise ValueError('aggregate-body-cap')
  req=urllib.request.Request(prior['url'],headers={'Range':f'bytes={a}-{b}','If-Match':etag,'Accept-Encoding':'identity'})
  with urllib.request.urlopen(req,timeout=20)as response:
   row={'member':name,'range':[a,b],'status':response.status,'etag':response.headers.get('ETag'),'last_modified':response.headers.get('Last-Modified'),'content_range':response.headers.get('Content-Range'),'content_length':response.headers.get('Content-Length')};r['requests'].append(row);save()
   if response.status!=206 or response.url!=prior['url']or row['etag']!=etag or row['last_modified']!=r['last_modified']or row['content_range']!=f'bytes {a}-{b}/{prior["publisher_archive_bytes"]}'or int(row['content_length']or'-1')!=n:raise ValueError('strict-range-identity-required-before-body')
   body=response.read(n+1);r['new_body_bytes']+=len(body);row.update(actual_body_bytes=len(body),sha256=hashlib.sha256(body).hexdigest())
   if len(body)!=n:raise ValueError('range-length')
  d=zlib.decompressobj(-15);prefix=d.decompress(body,4096)
  f={'member':name,'zip_declared_bytes':e['uncompressed_bytes'],'decoded_prefix_bytes':len(prefix),'prefix_sha256':hashlib.sha256(prefix).hexdigest(),'whole_member_crc_verified':False}
  if len(prefix)>=1364 and prefix[1080:1082]==b'\x53\xef':
   blocks=struct.unpack_from('<I',prefix,1028)[0];blocksize=1024<<struct.unpack_from('<I',prefix,1048)[0];incompat=struct.unpack_from('<I',prefix,1120)[0]
   if incompat&0x80:blocks+=struct.unpack_from('<I',prefix,1360)[0]<<32
   f.update(format='raw-ext-filesystem-superblock',superblock_magic_hex='53ef',block_bytes=blocksize,total_blocks=blocks,filesystem_logical_bytes=blocksize*blocks,logical_bytes_equal_zip_declared=blocksize*blocks==e['uncompressed_bytes'],allocated_host_bytes=None)
  elif len(prefix)>=1152 and prefix[1024:1028]==b'\xe2\xe1\xf5\xe0':
   blocksize=1<<prefix[1036];blocks=struct.unpack_from('<I',prefix,1060)[0];f.update(format='raw-erofs-filesystem',superblock_magic_hex=prefix[1024:1028].hex(),block_bytes=blocksize,total_blocks=blocks,filesystem_logical_bytes=blocksize*blocks,logical_bytes_equal_zip_declared=blocksize*blocks==e['uncompressed_bytes'],allocated_host_bytes=None)
  else:f.update(format='unclassified-prefix',superblock_magic_hex=prefix[1080:1082].hex())
  r['filesystems'].append(f);save()
 r['state']='passed'
except Exception as error:r.update(state='failed',error=type(error).__name__+':'+str(error))
finally:r.update(total_range_body_bytes=r['prior_body_bytes']+r['new_body_bytes'],whole_wall_s=time.monotonic()-t);save();print(json.dumps(r))
raise SystemExit(0 if r['state']=='passed' else 1)
