"""Actual native-only linkage/notice hashes; no blanket distribution-license claim."""
import hashlib,json,re,subprocess
from pathlib import Path


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 here=Path(__file__).resolve().parent;frozen=json.loads((here/'runtime-freeze.json').read_text());libraries=[];packages=set()
 for line in frozen['actual_dynamic_linkage'].splitlines():
  paths=[Path(t)for t in line.split()if t.startswith('/')]
  for path in paths:
   actual=path.resolve();owners=[]
   if '/basalt-'not in str(actual):
    query=subprocess.run(['dpkg-query','-S',str(actual)],capture_output=True,text=True)
    for row in query.stdout.splitlines():
     if ': 'in row:
      names,_=row.split(': ',1)
      owners+=names.split(', ')
   packages.update(owners);libraries.append({'loaded_path':str(path),'resolved_path':str(actual),'sha256':sha(actual),'installed_Debian_owners':owners})
 notices=[]
 for package in sorted(packages):
  plain=package.split(':')[0];path=Path('/usr/share/doc')/plain/'copyright'
  version=subprocess.run(['dpkg-query','-W','-f=${Package} ${Version}',package],capture_output=True,text=True).stdout
  record={'package_version':version,'notice_path':str(path),'notice_sha256':None}
  if path.exists():
   record['notice_sha256']=sha(path);record['observed_license_labels']=sorted(set(re.findall(r'^License:\s*(.+)',path.read_text(errors='replace'),re.M)))
  notices.append(record)
 for name,path in [('OpenGV-extracted','/workspace/scratch/basalt-public-replay-external/native-prefix/usr/share/doc/libopengv-dev/copyright'),('OpenCV-extracted','/workspace/scratch/basalt-public-replay-external/native-prefix/usr/share/doc/libopencv-core-dev/copyright')]:
  p=Path(path);notices.append({'package_version':name,'notice_path':str(p),'notice_sha256':sha(p),'observed_license_labels':sorted(set(re.findall(r'^License:\s*(.+)',p.read_text(),re.M)))})
 result={'scope':'local undistributed native benchmark only; no app source/bundle/system package mutation','binary_sha256':frozen['binary_sha256'],'runtime_freeze_sha256':sha(here/'runtime-freeze.json'),'libraries':libraries,'notice_files':notices,'material_actual_transitive_terms':'OpenCV imgcodecs dynamically links GDAL and Poppler; installed Poppler notice includes GPL-2 or GPL-3. Not a wholly permissive dependency closure.','original_wrapper_license':'MIT scoped only to original Walkthu harness source; dependency terms separate','source_dependencies':'Existing Basalt BSD3, Eigen MPL2/file-level additional terms, Sophus/fmt/json/magic_enum MIT, cereal BSD3,TBB Apache2+ITT BSD as source pins; unchanged prior audit.','limits':['Copyright hashes and observed labels identify actual source notices, not a complete legal compatibility/distribution assessment.','No binary is committed/distributed and no dependency is imported into the application.','Browser camera-pixel pipeline has no reason to ship this broad native image-file codec closure.']}
 (here/'results/license-closure.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'loaded_library_count':len(libraries),'notice_count':len(notices),'license_audit_sha256':sha(here/'results/license-closure.json')}))


if __name__=='__main__':main()
