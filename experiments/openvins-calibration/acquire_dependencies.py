"""Authenticated bounded Debian package acquisition; external isolated prefix only."""
import argparse
import hashlib
import json
import subprocess
import tarfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE=Path(__file__).resolve().parent


def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        while block:=stream.read(65536):h.update(block)
    return h.hexdigest()


def destination(root,name):
    p=Path(name)
    if p.is_absolute() or '..' in p.parts:
        raise ValueError('Unsafe package member')
    target=root/p
    if target!=root and root not in target.resolve().parents:
        raise ValueError('Package member escape')
    return target


def extract_members(archive,root,state,limit):
    """Prospective global extraction cap, no special/escaping/absolute links."""
    links=[]
    for member in archive:
        target=destination(root,member.name)
        if member.isdir():
            target.mkdir(parents=True,exist_ok=True)
        elif member.isreg():
            if member.size<0 or state['regular_bytes']+member.size>limit:
                raise ValueError('Global extraction cap before member write')
            if target.is_symlink():raise ValueError('Refuse regular write through symlink')
            body=archive.extractfile(member)
            if body is None:raise ValueError('Missing regular body')
            target.parent.mkdir(parents=True,exist_ok=True)
            if target.exists():
                # Shared paths across authenticated packages must be identical.
                with target.open('rb') as prior:
                    while block:=body.read(65536):
                        if prior.read(len(block))!=block:raise ValueError('Differing shared file')
                    if prior.read(1):raise ValueError('Differing shared file length')
            else:
                with target.open('xb') as writer:
                    remaining=member.size
                    while remaining:
                        block=body.read(min(65536,remaining))
                        if not block:raise ValueError('Truncated regular member')
                        writer.write(block);remaining-=len(block)
            state['regular_bytes']+=member.size
        elif member.issym():
            link=Path(member.linkname)
            if link.is_absolute():raise ValueError('Absolute package link rejected')
            resolved=(target.parent/link).resolve()
            if resolved!=root and root not in resolved.parents:
                raise ValueError('Package link escape')
            links.append((target,member.linkname))
        else:
            raise ValueError('Special or hardlink member unsupported')
    for target,link in links:
        target.parent.mkdir(parents=True,exist_ok=True)
        if target.is_symlink():
            if target.readlink()!=Path(link):raise ValueError('Differing package symlink')
        elif target.exists():raise ValueError('Link would overwrite regular file')
        else:target.symlink_to(link)


def extract_package(path,root,state,limit):
    child=subprocess.Popen(['dpkg-deb','--fsys-tarfile',str(path)],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    try:
        with tarfile.open(fileobj=child.stdout,mode='r|') as archive:
            extract_members(archive,root,state,limit)
        _,error=child.communicate(timeout=30)
        if child.returncode:raise ValueError('Package extraction failed: '+error.decode(errors='replace')[:200])
    except BaseException:
        child.kill();child.wait();raise


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--external',type=Path,required=True)
    args=parser.parse_args();root=args.external.resolve();repo=HERE.parents[1]
    if root==repo or repo in root.parents:raise ValueError('External prefix required')
    root.mkdir(parents=True,exist_ok=True)
    receipt=root/'dependency-acquisition.json'
    if receipt.exists():raise ValueError('Preserve previous attempt; reviewed resumption required')
    pins=json.loads((HERE/'dependency-pins.json').read_text());prefix=root/'native-prefix'
    if prefix.exists():raise ValueError('Fresh native prefix required')
    prefix.mkdir();packages=root/'debian';packages.mkdir(exist_ok=True)
    state={'status':'pending','protocol_sha256':sha(HERE/'protocol.md'),'dependency_pins_sha256':sha(HERE/'dependency-pins.json'),
           'transfer_bytes':0,'regular_bytes':0,'attempts':[],'packages':[]}
    start=time.monotonic()
    def save():
        temp=receipt.with_suffix('.tmp');temp.write_text(json.dumps(state,indent=2,allow_nan=False)+'\n');temp.replace(receipt)
    save()
    try:
        metadata=Path(pins['signed_metadata_cache']);release=root/'dependency-authenticated-Release'
        command=['sqv','--keyring','/usr/share/keyrings/debian-archive-keyring.pgp','--output',str(release),'--cleartext',str(metadata/'InRelease')]
        done=subprocess.run(command,capture_output=True,text=True,timeout=15)
        signature_log=root/'dependency-signature.log';signature_log.write_text(done.stdout+done.stderr)
        if done.returncode:raise ValueError('Debian signature failed')
        signed=release.read_text().split('SHA256:\n',1)[1].split('\n\n',1)[0].splitlines()
        rows=[line.split() for line in signed if line.strip().endswith('main/binary-amd64/Packages.xz')]
        if len(rows)!=1 or rows[0][0]!=pins['index_sha256'] or sha(metadata/'Packages.xz')!=pins['index_sha256']:
            raise ValueError('Authenticated package index mismatch')
        state['signature']={'verified':True,'command':command,'signature_log_sha256':sha(signature_log),
                            'keyring_sha256':sha('/usr/share/keyrings/debian-archive-keyring.pgp'),
                            'inrelease_sha256':sha(metadata/'InRelease'),'index_sha256':pins['index_sha256']}
        save()
        for row in pins['packages']:
            name=Path(row['Filename']).name;target=packages/name;expected=int(row['Size'])
            cached=metadata/name
            if cached.exists():
                if cached.stat().st_size!=expected or sha(cached)!=row['SHA256']:
                    raise ValueError('Existing package cache pin mismatch')
                source=cached;origin='authenticated-prior-cache'
            else:
                source=target;origin='anonymous-authenticated-Debian-HTTPS'
                if target.exists():raise ValueError('Unreceipted package output')
                for attempt in range(3):
                    remaining=900-(time.monotonic()-start)
                    if remaining<=0:raise TimeoutError('Dependency acquisition900s combined cap')
                    if expected+1>pins['transfer_cap_bytes']-state['transfer_bytes']:
                        raise ValueError('Combined package transfer cap')
                    event={'package':row['Package'],'attempt':attempt+1,'state':'pending','received_bytes':0}
                    state['attempts'].append(event);save()
                    partial=target.with_suffix('.partial')
                    try:
                        with urllib.request.urlopen(pins['repository']+row['Filename'],timeout=min(30,remaining)) as response,partial.open('xb') as writer:
                            while True:
                                if time.monotonic()-start>=900:
                                    raise TimeoutError('Dependency transfer900s combined cap')
                                remain=pins['transfer_cap_bytes']-state['transfer_bytes']
                                if remain<=0:raise ValueError('Combined package transfer exhausted')
                                block=response.read(min(65536,remain))
                                if not block:break
                                state['transfer_bytes']+=len(block);event['received_bytes']+=len(block)
                                if event['received_bytes']>expected:raise ValueError('Signed package size exceeded')
                                writer.write(block)
                        if partial.stat().st_size!=expected or sha(partial)!=row['SHA256']:
                            raise ValueError('Signed package digest/length mismatch')
                        partial.rename(target);event['state']='verified';save();break
                    except BaseException as error:
                        event.update(state='failed',error=type(error).__name__);save()
                        if attempt==2 or not isinstance(error,(urllib.error.URLError,TimeoutError)):raise
                    finally:
                        if partial.exists():partial.unlink()
            if time.monotonic()-start>900:raise TimeoutError('Dependency deadline before extraction')
            before=state['regular_bytes'];extract_package(source,prefix,state,pins['extraction_cap_bytes'])
            state['packages'].append({'package':row['Package'],'version':row['Version'],'bytes':expected,'sha256':row['SHA256'],
                                      'origin':origin,'extracted_regular_bytes':state['regular_bytes']-before})
            save()
        state.update(status='verified',wall_s=time.monotonic()-start,system_install=False,compiler_or_estimator_started=False)
        save()
    except BaseException as error:
        state.update(status='failed',failure=type(error).__name__+': '+str(error)[:240],wall_s=time.monotonic()-start)
        save();raise
    print(json.dumps({k:v for k,v in state.items()if k not in ['packages','attempts','signature']}))

if __name__=='__main__':main()
