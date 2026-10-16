"""Static notices/ELF dependency metadata audit; never executes candidate libraries."""
import argparse,hashlib,json,re,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent

def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb')as f:
        while b:=f.read(65536):h.update(b)
    return h.hexdigest()

def elf(path):
    with path.open('rb')as f:return f.read(4)==b'\x7fELF'

def dynamic(path):
    r=subprocess.run(['readelf','-d',str(path)],capture_output=True,text=True,timeout=5)
    if r.returncode:raise ValueError('ELF metadata inspection failed')
    needed=re.findall(r'\(NEEDED\).*\[([^\]]+)\]',r.stdout)
    soname=re.findall(r'\(SONAME\).*\[([^\]]+)\]',r.stdout)
    return needed,soname[0]if soname else None

def main():
    p=argparse.ArgumentParser();p.add_argument('--external',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    root=args.external.resolve();prefix=root/'native-prefix';libs=prefix/'usr/lib/x86_64-linux-gnu'
    receipt=json.loads((root/'dependency-acquisition.json').read_text());pins=json.loads((HERE/'dependency-pins.json').read_text())
    assert receipt['status']=='verified' and len(receipt['packages'])==len(pins['packages'])==68
    notices=[]
    for row in pins['packages']:
        notice=prefix/'usr/share/doc'/row['Package']/'copyright'
        if not notice.is_file():raise ValueError('Missing package copyright: '+row['Package'])
        text=notice.read_text(errors='strict')
        names=sorted(set(re.findall(r'^License:\s*(.+)',text,re.M)))
        notices.append({'package':row['Package'],'version':row['Version'],'copyright_sha256':sha(notice),
                        'copyright_relative_path':str(notice.relative_to(prefix)),
                        'declared_license_fields':names,'structured_fields_present':bool(names)})
    prefix_elf={};inspected={}
    for path in (prefix/'usr/lib').rglob('*'):
        if path.is_symlink()or not path.is_file()or not elf(path):continue
        needed,soname=dynamic(path);inspected[str(path)]={'needed':needed,'soname':soname}
        if soname:
            if soname in prefix_elf and sha(path)!=sha(prefix_elf[soname]):raise ValueError('Ambiguous prefix SONAME')
            prefix_elf[soname]=path
    result=subprocess.run(['/sbin/ldconfig','-p'],capture_output=True,text=True,timeout=5)
    system={}
    for line in result.stdout.splitlines():
        m=re.match(r'\s*(\S+)\s+\(.*x86-64.*\)\s+=>\s+(\S+)',line)
        if m:system.setdefault(m[1],Path(m[2]))
    required=['libceres.so.4','libboost_system.so.1.83.0','libboost_filesystem.so.1.83.0','libboost_thread.so.1.83.0','libboost_date_time.so.1.83.0']
    required+=['libopencv_'+n+'.so.410'for n in ['core','imgproc','imgcodecs','features2d','flann','calib3d','video','highgui']]
    todo=list(required);closure={};missing=[]
    while todo:
        name=todo.pop()
        if name in closure:continue
        path=prefix_elf.get(name,system.get(name))
        if path is None:missing.append(name);continue
        path=path.resolve();needed,soname=dynamic(path)
        closure[name]={'path':str(path),'sha256':sha(path),'origin':'isolated-prefix'if prefix in path.parents else 'existing-system',
                       'needed':needed,'SONAME':soname}
        todo.extend(n for n in needed if n not in closure)
    if missing:raise ValueError('Unresolved ELF prerequisites: '+str(sorted(set(missing))))
    # Existing runtime dependencies need their actual notices too, rather than a
    # blanket claim that every shared library has one permissive license.
    system_paths={row['path']for row in closure.values()if row['origin']=='existing-system'}
    wanted_names={Path(path).name for path in system_paths}
    by_basename={}
    # Read each installed-package file list once. Hundreds of dpkg wildcard
    # searches would repeatedly scan the database and exceeded the20s guard.
    for filelist in Path('/var/lib/dpkg/info').glob('*.list'):
        package=filelist.name[:-5]
        with filelist.open()as stream:
            for line in stream:
                name=line.rstrip('\n').rsplit('/',1)[-1]
                if name in wanted_names:by_basename.setdefault(name,set()).add(package)
    owners=sorted({package for path in system_paths for package in by_basename.get(Path(path).name,set())})
    missing_owners=sorted(path for path in system_paths if not by_basename.get(Path(path).name))
    system_notices=[]
    for package in owners:
        notice=Path('/usr/share/doc')/package.split(':')[0]/'copyright'
        if not notice.is_file():raise ValueError('Missing system runtime copyright: '+package)
        text=notice.read_text(errors='replace')
        system_notices.append({'package':package,'notice_path':str(notice),'sha256':sha(notice),
                               'declared_license_fields':sorted(set(re.findall(r'^License:\s*(.+)',text,re.M)))})
    if missing_owners:raise ValueError('Unresolved system runtime package ownership: '+str(missing_owners))
    ceres=(libs/'cmake/Ceres/CeresConfig.cmake').read_text()
    eigen=(prefix/'usr/include/eigen3/Eigen/src/Core/util/Macros.h').read_text()
    cv=(prefix/'usr/include/opencv4/opencv2/core/version.hpp').read_text()
    ceres_target=(libs/'cmake/Ceres/CeresTargets.cmake').read_text()
    abi={'ceres_exact_eigen_requirement':re.search(r'set\(CERES_EIGEN_VERSION\s+"?([^"\)\s]+)',ceres).group(1),
         'eigen_headers':[int(re.search(r'#define EIGEN_'+n+r'_VERSION\s+(\d+)',eigen).group(1))for n in ['WORLD','MAJOR','MINOR']],
         'opencv_headers':[int(re.search(r'#define CV_VERSION_'+n+r'\s+(\d+)',cv).group(1))for n in ['MAJOR','MINOR','REVISION']],
         'ceres_requires_cxx17':'cxx_std_17'in ceres_target,
         'openvins_has_ceres22_manifold_branch':'CERES_VERSION_MINOR >= 2'in(root/'source/ov_init/src/ceres/State_JPLQuatLocal.h').read_text(),
         'system_runtime_abi_execution_tested':False}
    assert abi['ceres_exact_eigen_requirement']=='3.4.0'and abi['eigen_headers']==[3,4,0]and abi['opencv_headers']==[4,10,0]
    upstream=root/'source/LICENSE'
    outcome={'scope':'Read-only signed-package notices and ELF/CMake/header metadata; no configure/compile/library execution/benchmark data',
             'dependency_receipt_sha256':sha(root/'dependency-acquisition.json'),'source_receipt_sha256':sha(root/'source-acquisition.json'),
             'source_license':{'root_notice_sha256':sha(upstream),'license':'GPLv3 root and GPL-3.0-or-later source headers; standalone experiment, not app integration'},
             'packages':notices,'package_copyright_notices':len(notices),'prefix_elf_objects_inspected':len(inspected),
             'runtime_roots':required,'resolved_elf_closure':closure,'unresolved_sonames':missing,'abi_metadata':abi,
             'system_runtime_notices':system_notices,'system_runtime_package_ownership_missing':missing_owners,
             'rights_limits':['All acquired package copyright texts retained in isolated prefix; fields summarize notices, not silent permissive relicensing',
                            'SuiteSparse includes LGPL/GPL/BSD/Apache components; standalone GPL route only, app distribution not reviewed',
                            'Existing system codec/GUI/math/runtime package ownership and installed copyright hashes inspected; not silently relicensed',
                            'Source/header/SONAME closure is not successful link or physical calibration proof; compiler preflight still required'],
             'checker_sha256':sha(__file__)}
    args.output.write_text(json.dumps(outcome,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'package_notices':len(notices),'prefix_ELF':len(inspected),'resolved_closure':len(closure),'unresolved':missing,'abi':abi,'artifact_sha256':sha(args.output)}))
if __name__=='__main__':main()
