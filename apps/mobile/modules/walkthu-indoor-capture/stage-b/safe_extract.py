"""Original bounded tool extraction. Links must resolve to declared internal members."""
import os,pathlib,posixpath,stat,tarfile,zipfile

LIMIT=2147483648
MAX_MEMBERS=30000

def name(value):
 if not isinstance(value,str) or '\x00' in value or '\\' in value or value.startswith('/') or ':' in value:raise ValueError('unsafe archive path')
 parts=value.split('/')
 if '..' in parts:raise ValueError('parent path')
 result=posixpath.normpath(value)
 if result in ['.',''] or result.startswith('../'):raise ValueError('empty path')
 return result

def link_target(member,target,hard,records,declared):
 if not target or target.startswith('/') or '\\' in target or '\x00' in target or ':' in target:raise ValueError('unsafe link')
 # Process components BEFORE normalization. Traversing a declared link prefix is rejected;
 # otherwise alias/../.. could escape despite a superficially internal normalized path.
 components=([] if hard else posixpath.dirname(member).split('/'))+target.split('/')
 cursor=[]
 for index,part in enumerate(components):
  if part in ['', '.']:continue
  if part=='..':
   if not cursor:raise ValueError('link escape')
   cursor.pop();continue
  cursor.append(part);current='/'.join(cursor)
  if current not in declared:raise ValueError('undeclared link component')
  value=records.get(current)
  if index<len(components)-1 and value and value['kind'] in ['symlink','hardlink']:raise ValueError('link target traverses link component')
  if index<len(components)-1 and value and value['kind']=='file':raise ValueError('link target traverses file')
 result='/'.join(cursor)
 if not result:raise ValueError('link root escape')
 return result

def extract(archive,destination,remaining=LIMIT):
 if remaining<1 or remaining>LIMIT:raise ValueError('expanded budget')
 destination=pathlib.Path(destination)
 if destination.exists():raise ValueError('refuse existing extraction')
 records={};expanded=0
 is_zip=zipfile.is_zipfile(archive)
 reader=zipfile.ZipFile(archive) if is_zip else tarfile.open(archive,'r:gz')
 try:
  for item in reader.infolist() if is_zip else reader:
   member=name(item.filename if is_zip else item.name)
   if len(records)>=MAX_MEMBERS or member in records:raise ValueError('member count/duplicate')
   if is_zip:
    mode=(item.external_attr>>16)&0xffff
    kind='dir' if item.is_dir() else 'symlink' if stat.S_ISLNK(mode) else 'file'
    size=item.file_size
    if item.flag_bits&1:raise ValueError('encrypted zip')
    if kind=='symlink' and size>4096:raise ValueError('link length')
    target=reader.read(item).decode('utf-8') if kind=='symlink' else None
   else:
    mode=item.mode
    kind='dir' if item.isdir() else 'file' if item.isfile() else 'symlink' if item.issym() else 'hardlink' if item.islnk() else 'invalid'
    size=item.size;target=item.linkname if kind in ['symlink','hardlink'] else None
   if kind=='invalid' or size<0 or size>536870912:raise ValueError('type/member size')
   expanded+=size
   if expanded>remaining:raise ValueError('expanded cap')
   records[member]={'item':item,'kind':kind,'mode':mode,'target':target,'size':size}
  # Include implicit parent directories when validating link destinations.
  declared=set(records)
  for member in records:
   parent=posixpath.dirname(member)
   while parent:declared.add(parent);parent=posixpath.dirname(parent)
  resolved={}
  for member,record in records.items():
   if record['kind'] not in ['symlink','hardlink']:continue
   current=link_target(member,record['target'],record['kind']=='hardlink',records,declared);seen={member}
   for _ in range(32):
    if current in seen:raise ValueError('link cycle')
    seen.add(current)
    if current not in declared:raise ValueError('undeclared link target')
    next_record=records.get(current)
    if next_record and next_record['kind'] in ['symlink','hardlink']:
     current=link_target(current,next_record['target'],next_record['kind']=='hardlink',records,declared);continue
    resolved[member]=current;break
   else:raise ValueError('link depth')
  # No regular file may traverse an archive-declared link parent.
  for member in records:
   parent=posixpath.dirname(member)
   while parent:
    if parent in records and records[parent]['kind'] in ['symlink','hardlink']:raise ValueError('link parent')
    parent=posixpath.dirname(parent)
  destination.mkdir(parents=True)
  for member,record in records.items():
   target=destination/member
   if record['kind']=='dir':target.mkdir(parents=True,exist_ok=True)
   elif record['kind']=='file':
    target.parent.mkdir(parents=True,exist_ok=True)
    source=reader.open(record['item']) if is_zip else reader.extractfile(record['item'])
    count=0
    with source,target.open('xb') as output:
     while True:
      chunk=source.read(65536)
      if not chunk:break
      count+=len(chunk)
      if count>record['size']:raise ValueError('expanded member mismatch')
      output.write(chunk)
    if count!=record['size']:raise ValueError('short member')
    target.chmod((record['mode']&0o777&~0o022)|0o400)
  for member,record in records.items():
   if record['kind'] not in ['symlink','hardlink']:continue
   target=destination/member;target.parent.mkdir(parents=True,exist_ok=True)
   if record['kind']=='symlink':target.symlink_to(record['target'])
   else:
    source=destination/resolved[member]
    if not source.is_file() or source.is_symlink():raise ValueError('hardlink requires resolved regular file')
    os.link(source,target)
  return {'expanded_bytes':expanded,'members':len(records),'symlinks':sum(r['kind']=='symlink' for r in records.values()),'hardlinks':sum(r['kind']=='hardlink' for r in records.values())}
 finally:reader.close()
