"""MIT. Verify fixed build context before running a future fresh diagnostic artifact."""
import argparse
import hashlib
import json
from pathlib import Path


def check(receipt_bytes,expected_receipt_sha256,calibration,config,processing):
    if hashlib.sha256(receipt_bytes).hexdigest()!=expected_receipt_sha256:raise ValueError('Expected actual build receipt required')
    receipt=json.loads(receipt_bytes)
    if receipt.get('status')!='passed' or receipt.get('compiled_artifacts_complete') is not True:raise ValueError('Actual fresh artifact not complete')
    context=receipt['runtime_context']
    for name,path in (('calibration',calibration),('config',config)):
        path=Path(path)
        if not path.is_file() or path.is_symlink() or not 0<path.stat().st_size<=1024*1024:raise ValueError('Bounded runtime context required')
        if hashlib.sha256(path.read_bytes()).hexdigest()!=context[name]['sha256']:raise ValueError('Runtime input differs from compiled diagnostic context')
    if processing!=context['image_processing_identity']:raise ValueError('Image-processing scope differs from compiled context')
    return {'matched_build_context':True,'physical_calibration_qualified':False,'candidate_or_reference_rows_opened':False}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('receipt',type=Path);parser.add_argument('expected_receipt_sha256')
    parser.add_argument('calibration',type=Path);parser.add_argument('config',type=Path);parser.add_argument('processing')
    args=parser.parse_args()
    if args.receipt.stat().st_size>4*1024*1024:raise ValueError('Bounded build receipt required')
    print(json.dumps(check(args.receipt.read_bytes(),args.expected_receipt_sha256,args.calibration,args.config,args.processing)))
