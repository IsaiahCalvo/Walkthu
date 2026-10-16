"""Original bounded byte identity for an existing generated harness/cache before reuse."""
import hashlib,os,pathlib,stat

def bounded_paths(root,check,max_entries):
 paths=[]
 for path in root.rglob('*'):
  check()
  if len(paths)>=max_entries:raise ValueError('cache entry bound before sort')
  paths.append(path)
 return sorted(paths)

def capture(root,check=lambda:None,allowed_links=None,max_entries=30000,max_bytes=2147483648):
 root=pathlib.Path(root);allowed_links=allowed_links or {}
 if not root.is_dir() or root.is_symlink():raise ValueError('cache root required')
 rows=[];total=0
 for path in bounded_paths(root,check,max_entries):
  check();relative=str(path.relative_to(root));before=path.lstat()
  if len(rows)>=max_entries:raise ValueError('cache entry bound')
  if stat.S_ISLNK(before.st_mode):
   target=os.readlink(path)
   if allowed_links.get(relative)!=target:raise ValueError('cache link not explicitly admitted')
   rows.append({'path':relative,'kind':'link','target':target})
  elif stat.S_ISDIR(before.st_mode):rows.append({'path':relative,'kind':'directory'})
  elif stat.S_ISREG(before.st_mode):
   total+=before.st_size
   if total>max_bytes:raise ValueError('cache byte bound')
   digest=hashlib.sha256();count=0
   with path.open('rb') as stream:
    while True:
     check();chunk=stream.read(65536)
     if not chunk:break
     count+=len(chunk)
     if count>before.st_size:raise ValueError('cache changed while reading')
     digest.update(chunk)
   after=path.lstat()
   if count!=before.st_size or (before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_ino,after.st_size,after.st_mtime_ns):raise ValueError('cache changed while reading')
   rows.append({'path':relative,'kind':'file','bytes':count,'sha256':digest.hexdigest()})
  else:raise ValueError('special cache entry')
 return {'root':str(root),'entries':rows,'entry_count':len(rows),'file_bytes':total,'allowed_links':dict(allowed_links)}

def verify(expected,check=lambda:None):
 actual=capture(expected['root'],check,expected.get('allowed_links'))
 if actual!=expected:raise ValueError('existing cache identity changed')
 return actual

def inventory(root,check=lambda:None,max_entries=30000):
 """Post-terminal metadata only, preserving unknown byte identity for changed cache outputs."""
 root=pathlib.Path(root);rows=[];total=0
 if not root.is_dir() or root.is_symlink():raise ValueError('cache inventory root required')
 for path in bounded_paths(root,check,max_entries):
  check();value=path.lstat()
  if len(rows)>=max_entries:raise ValueError('cache inventory entry cap')
  kind='link' if stat.S_ISLNK(value.st_mode) else 'directory' if stat.S_ISDIR(value.st_mode) else 'file' if stat.S_ISREG(value.st_mode) else 'special'
  rows.append({'path':str(path.relative_to(root)),'kind':kind,'bytes':value.st_size if kind=='file' else None,'sha256':None})
  if kind=='file':total+=value.st_size
 return {'root':str(root),'qualification':'metadata only; changed output byte identity unknown, not future cache admission','entry_count':len(rows),'file_bytes':total,'entries':rows}

def admit_sdk_metadata(original,previous_after,actual,approved):
 """Admit exactly3 known resolver files, never changed/removed original SDK bytes."""
 def index(rows):
  result={}
  for row in rows:
   if not isinstance(row,dict) or not isinstance(row.get('path'),str) or row['path'] in result:raise ValueError('SDK record path/duplicate')
   result[row['path']]=row
  return result
 baseline=index(original)
 paths={'.knownPackages','platforms/android-36/package.xml','build-tools/36.0.0/package.xml'}
 if set(approved)!=paths or any(path in baseline or approved[path].get('path')!=path for path in approved):raise ValueError('SDK approved metadata context')
 expected={**baseline,**approved}
 if index(previous_after)!=expected or index(actual)!=expected:raise ValueError('SDK binary/metadata identity changed')
 return {'original_record_count':len(baseline),'approved_resolver_record_count':3,'strict_post_equality_resumes':True}
