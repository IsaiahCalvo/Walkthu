"""Pre-build full-method pin, then pre-data compiled-runtime pin; no event reads."""
import argparse,hashlib,json,re,subprocess
from pathlib import Path

HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/basalt-runtime-external')


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify(path):
    result=json.loads(Path(path).read_text())
    if any(sha(p)!=h for p,h in result['files_sha256'].items()):raise ValueError('Frozen source/runtime changed')
    return result


def main():
    parser=argparse.ArgumentParser();parser.add_argument('phase',choices=['method','runtime']);args=parser.parse_args()
    if args.phase=='method':
        verify(HERE/'source-freeze.json')
        paths=[p for p in HERE.iterdir()if p.is_file()and p.name not in {'method-freeze.json','runtime-freeze.json'}]
        paths += [BASE/'authored-build/compile_commands.json',BASE/'authored-build/backend/libbasalt_headless_subset.a',
                  BASE/'authored-build/basalt_authored_generate',BASE/'authored-build/fmt/libfmt.a',
                  BASE/'authored-build/gnu_14.2_cxx17_64_release/libtbb.so',
                  BASE/'source/data/tumvi_512_ds_calib.json',BASE/'source/data/tumvi_512_config.json',
                  Path('/usr/bin/c++').resolve(),Path('/usr/bin/ar').resolve(),
                  HERE.parent/'basalt-runtime/authored/generate.cpp',HERE.parent/'basalt-runtime/authored/common.h']
        result={'kind':'full-method-before-any-generation-or-candidate-data','files_sha256':{str(p):sha(p)for p in sorted(set(paths))},
                'source_component_sha256':sha(HERE/'source-freeze.json'),'new_sensor_download_bytes':0,
                'authored_reference_read_by_candidate_or_analysis':False}
        destination=HERE/'method-freeze.json'
    else:
        verify(HERE/'method-freeze.json');verify(HERE/'source-freeze.json')
        build=json.loads((HERE/'results/build.json').read_text())
        if build['status']!='complete'or not build['within_budget']:raise ValueError('Successful bounded native build required')
        binary=Path(build['binary'])
        if sha(binary)!=build['binary_sha256']:raise ValueError('Compiled candidate changed')
        ldd=subprocess.run(['ldd',str(binary)],check=True,capture_output=True,text=True).stdout
        libraries={Path(p).resolve()for p in re.findall(r'(?:=>\s*)?(/[^\s]+)',ldd)if Path(p).is_file()}
        if any('opencv'in str(p).lower()for p in libraries):raise ValueError('Unexpected OpenCV dependency in metadata-only backend')
        paths=[binary,HERE/'method-freeze.json',HERE/'source-freeze.json',HERE/'results/build.json',Path(build['binary']).parent/'libbasalt_support_observer.a',*libraries]
        result={'kind':'compiled-runtime-before-authored-event-generation','files_sha256':{str(p):sha(p)for p in sorted(set(paths))},
                'method_freeze_sha256':sha(HERE/'method-freeze.json'),'binary_sha256':sha(binary),
                'dynamic_library_paths':[str(p)for p in sorted(libraries)],'no_OpenCV_dependency_observed':True,
                'source_sensor_reference_rows_read':False,'native_qualified_positions':0}
        destination=HERE/'runtime-freeze.json'
    destination.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'phase':args.phase,'sha256':sha(destination),'leaves':len(result['files_sha256'])}))

if __name__=='__main__':main()
