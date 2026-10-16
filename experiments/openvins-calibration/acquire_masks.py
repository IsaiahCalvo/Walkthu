"""Two separately frozen official configuration masks; no camera/benchmark images."""
import argparse,hashlib,json,struct,time,urllib.request
from pathlib import Path
from acquire_source import validate_body
HERE=Path(__file__).resolve().parent

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--external',required=True,type=Path);args=parser.parse_args()
    root=args.external.resolve();receipt=root/'mask-acquisition.json'
    if receipt.exists():raise ValueError('Preserve previous mask attempt')
    pins=json.loads((HERE/'mask-allowlist.json').read_text())
    prior=json.loads((root/'source-acquisition.json').read_text())
    assert prior['status']=='verified' and prior['body_bytes']+pins['declared_bytes']<=pins['combined_source_cap_bytes']
    result={'status':'pending','protocol_sha256':hashlib.sha256((HERE/'protocol.md').read_bytes()).hexdigest(),'files':[],'transfer_bytes':0,'native_or_benchmark_execution':False}
    def save():
        p=receipt.with_suffix('.tmp');p.write_text(json.dumps(result,indent=2)+'\n');p.replace(receipt)
    save();start=time.monotonic()
    try:
        for row in pins['files']:
            assert row['bytes']<=pins['separate_mask_cap_bytes']
            url='https://raw.githubusercontent.com/rpng/open_vins/'+pins['revision']+'/'+row['path']
            with urllib.request.urlopen(url,timeout=25)as response:data=response.read(row['bytes']+1)
            result['transfer_bytes']+=len(data)
            assert prior['transfer_bytes']+result['transfer_bytes']<=pins['combined_source_cap_bytes']
            observed=validate_body(row,data)
            if data[:8]!=b'\x89PNG\r\n\x1a\n' or data[12:16]!=b'IHDR' or struct.unpack('>II',data[16:24])!=(512,512):
                raise ValueError('Unexpected official mask encoding/dimensions')
            target=root/'source'/row['path'];target.parent.mkdir(parents=True,exist_ok=True)
            if target.exists():raise ValueError('Mask output already exists')
            target.write_bytes(data)
            result['files'].append({**row,'url':url,'sha256':observed,'dimensions':[512,512]});save()
        result.update(status='verified',body_bytes=sum(r['bytes']for r in result['files']),wall_s=time.monotonic()-start);save()
    except BaseException as error:
        result.update(status='failed',failure=type(error).__name__+': '+str(error)[:200],wall_s=time.monotonic()-start);save();raise
    print(json.dumps({k:v for k,v in result.items()if k!='files'}))
if __name__=='__main__':main()
