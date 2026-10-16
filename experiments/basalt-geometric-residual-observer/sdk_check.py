"""MIT. Existing SDK archive comparison as an owned, deadline-bounded subprocess."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile

def digest(stream):
    value=hashlib.sha256()
    while True:
        block=stream.read(1024*1024)
        if not block:return value.hexdigest()
        value.update(block)

def main():
    sdk=Path(sys.argv[1]).resolve();expected=json.loads(Path(sys.argv[2]).read_bytes())['SDK_expected']
    archive=sdk.parents[1]/'wasi-sdk-27.0-x86_64-linux.tar.gz'
    with archive.open('rb') as stream:
        if digest(stream)!=expected['archive_sha256']:raise ValueError('SDK archive changed')
    count=0
    with tarfile.open(archive,'r:gz') as container:
        for member in container:
            if not member.isfile():continue
            target=(sdk.parent/member.name).resolve()
            if sdk not in target.parents:raise ValueError('SDK archive path escape')
            with target.open('rb') as stream:
                if digest(stream)!=digest(container.extractfile(member)):raise ValueError('SDK extraction changed')
            count+=1
    with (sdk/'bin/clang++').open('rb') as stream:compiler=digest(stream)
    version=subprocess.check_output([str(sdk/'bin/clang++'),'--version'],text=True,timeout=5).strip()
    actual={'archive_sha256':expected['archive_sha256'],'regular_files_verified':count,'compiler_sha256':compiler,'compiler_version':version}
    if actual!=expected:raise ValueError('Actual SDK differs from original tool declaration')
    print(json.dumps({'passed':True,'SDK':actual}))

if __name__=='__main__':main()
