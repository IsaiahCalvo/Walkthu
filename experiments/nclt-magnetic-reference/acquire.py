"""Bounded anonymous acquisition of the single frozen NCLT session."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import tarfile
import urllib.request

ROOT=Path(__file__).resolve().parent
PROTOCOL_SHA='01257d28732487269339f52b6999298f4922a3188a2c39d8544b6a458d988120'
BASE='https://s3.us-east-2.amazonaws.com/nclt.perl.engin.umich.edu/'
FILES={'2012-01-08_sen.tar.gz':('sensor_data/2012-01-08_sen.tar.gz',119476983),
       'groundtruth_2012-01-08.csv':('ground_truth/groundtruth_2012-01-08.csv',115860468),
       'cov_2012-01-08.csv':('covariance/cov_2012-01-08.csv',457841)}


def sha(path):
    digest=hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda:stream.read(1048576),b''):digest.update(block)
    return digest.hexdigest()


def guard():
    if sha(ROOT/'protocol.md')!=PROTOCOL_SHA:raise RuntimeError('frozen protocol changed')


def acquire(cache):
    guard();cache=Path(cache).resolve();repo=ROOT.parents[1]
    if cache==repo or repo in cache.parents:raise ValueError('raw cache must be outside Git')
    cache.mkdir(parents=True,exist_ok=True);sources={};total=0
    for name,(relative,expected) in FILES.items():
        target=cache/name;url=BASE+relative
        if target.exists():
            if target.stat().st_size!=expected:raise ValueError('cached input length differs')
            metadata={'url':url,'cache_reused':True}
        else:
            request=urllib.request.Request(url,headers={'User-Agent':'Walkthu free source audit'})
            with urllib.request.urlopen(request,timeout=60) as response:
                if response.status!=200 or int(response.headers.get('Content-Length','-1'))!=expected:
                    raise RuntimeError('source HEAD/GET length/status differs')
                metadata={'url':url,'status':response.status,'etag':response.headers.get('ETag'),
                          'last_modified':response.headers.get('Last-Modified')}
                written=0
                temporary=target.with_suffix(target.suffix+'.partial')
                with temporary.open('wb') as destination:
                    while block:=response.read(1048576):
                        written+=len(block)
                        if written>expected or total+written>250000000:raise RuntimeError('download byte cap exceeded')
                        destination.write(block)
                if written!=expected:raise RuntimeError('incomplete source response')
                temporary.replace(target)
        total+=expected
        sources[name]={**metadata,'bytes':expected,'observed_sha256':sha(target),
                       'multipart_etag_is_not_raw_md5': bool('-' in metadata.get('etag',''))}
    archive_path=cache/'2012-01-08_sen.tar.gz'
    inventory=[];notices=[];selected=[];extracted_bytes=0
    with tarfile.open(archive_path,'r:gz') as archive:
        for member in archive:
            path=PurePosixPath(member.name)
            if path.is_absolute() or '..' in path.parts or member.issym() or member.islnk():
                raise RuntimeError('archive path/link rejected')
            inventory.append({'basename':path.name,'bytes':member.size,'regular':member.isfile()})
            if len(inventory)>10000:raise RuntimeError('member-count cap')
            if member.isfile() and any(token in path.name.lower() for token in ('readme','license','licence','copying')):
                if member.size>2000000:raise RuntimeError('notice cap')
                content=archive.extractfile(member).read()
                notices.append({'basename':path.name,'sha256':hashlib.sha256(content).hexdigest(),'bytes':len(content)})
                if any(term in content.decode(errors='replace').lower() for term in ('non-commercial','noncommercial','commercial use prohibited')):
                    raise RuntimeError('internal contradictory rights notice; stop')
                (cache/('notice-'+path.name)).write_bytes(content)
            if path.name=='ms25.csv':
                if not member.isfile() or selected or member.size>1000000000:raise RuntimeError('one regular ms25 member required')
                source=archive.extractfile(member);target=cache/'ms25.csv';written=0
                with target.open('wb') as destination:
                    while block:=source.read(1048576):
                        written+=len(block)
                        if written>1000000000:raise RuntimeError('extraction cap')
                        destination.write(block)
                if written!=member.size:raise RuntimeError('truncated ms25')
                extracted_bytes+=written;selected.append({'basename':'ms25.csv','bytes':written,'sha256':sha(target)})
    if len(selected)!=1:raise RuntimeError('missing unique ms25.csv')
    guard()
    manifest={'session':'2012-01-08','protocol_sha256':PROTOCOL_SHA,'data_license':'ODbL-1.0+DbCL-1.0',
              'total_sensor_reference_download_bytes':total,'new_download_cap_bytes':250000000,
              'extracted_signal_bytes':extracted_bytes,'extraction_cap_bytes':1000000000,
              'sources':sources,'selected':selected,'archive_member_inventory':inventory,'internal_notices':notices,
              'raw_inputs_outside_git':True,'whole_file_publisher_sha256_unavailable':True}
    (cache/'acquisition.json').write_text(json.dumps(manifest,indent=2)+'\n')
    return manifest


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cache',type=Path,required=True)
    result=acquire(parser.parse_args().cache)
    print(json.dumps({'download_bytes':result['total_sensor_reference_download_bytes'],
                      'extracted_signal_bytes':result['extracted_signal_bytes'],
                      'selected':result['selected'],'notice_count':len(result['internal_notices'])}))
