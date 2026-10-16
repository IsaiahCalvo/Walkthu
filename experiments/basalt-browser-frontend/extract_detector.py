"""MIT mechanical original-function extraction; no compilation or detector execution."""
import argparse,hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/basalt-browser-frontend-external')
OPENCV=ROOT/'opencv-4.10.0+dfsg-5'
BASALT=Path('/workspace/scratch/basalt-runtime-external/source/src/utils/keypoints.cpp')
def digest(raw):return hashlib.sha256(raw.encode()).hexdigest()
def interval(raw,start,end):
 if raw.count(start)!=1 or raw.count(end)!=1:raise ValueError('Nonunique original function boundaries')
 return raw[raw.index(start):raw.index(end)]
def bodies():
 fast=(OPENCV/'modules/features2d/src/fast.cpp').read_text();score=(OPENCV/'modules/features2d/src/fast_score.cpp').read_text();basalt=BASALT.read_text()
 return {'FAST_t':interval(fast,'template<int patternSize>\nvoid FAST_t(','\n#ifdef HAVE_OPENCL'),
 'makeOffsets':interval(score,'void makeOffsets(','\n#if VERIFY_CORNERS\nstatic void testCorner'),
 'cornerScore16':interval(score,'template<>\nint cornerScore<16>','\ntemplate<>\nint cornerScore<12>'),
 'detectKeypoints':interval(basalt,'void detectKeypoints(\n','\nvoid computeAngles(')}
def generate():
 selected=bodies();target=ROOT/'detector-port';target.mkdir(parents=True,exist_ok=True)
 original=(OPENCV/'modules/features2d/src/fast.cpp').read_text();notice=original[:original.index('#include "precomp.hpp"')]
 prefix=notice+'\n#include "bounded_cv.hpp"\n#define CV_SIMD128 0\n#define CV_TRY_AVX2 0\n#define VERIFY_CORNERS 0\n#define CV_Assert(x) walkthu_bounded_cv::demand(bool(x))\nnamespace walkthu_bounded_cv {\ntemplate<int patternSize>int cornerScore(const uchar*,const int[],int);\n'
 generated=prefix+selected['makeOffsets']+'\n'+selected['cornerScore16']+'\n'+selected['FAST_t']+'\nvoid FAST(InputArray image,std::vector<KeyPoint>& points,int threshold,bool nonmax){FAST_t<16>(image,points,threshold,nonmax);}\n}\n'
 (target/'opencv_fast_scalar.cpp').write_text(generated);(target/'bounded_cv.hpp').write_bytes((HERE/'bounded_cv.hpp').read_bytes())
 # Native extraction retains genuine cv::FAST and the entire original Basalt
 # detector body. Only its exported name changes to avoid symbol collision.
 basalt_notice=BASALT.read_text().split('#include',1)[0]
 native=basalt_notice+'#include <basalt/utils/keypoints.h>\n#include <opencv2/features2d.hpp>\nnamespace basalt { const int EDGE_THRESHOLD=19;\n'+selected['detectKeypoints'].replace('void detectKeypoints(','void detectKeypointsExtracted(',1)+'\n}\n'
 (target/'basalt_detect_native.cpp').write_text(native)
 adapted=basalt_notice+'#include <basalt/utils/keypoints.h>\n#include "bounded_cv.hpp"\nusing uchar=unsigned char;\n#define CV_8U 0\nnamespace cv=walkthu_bounded_cv;\nnamespace basalt {const int EDGE_THRESHOLD=19;\n'+selected['detectKeypoints'].replace('void detectKeypoints(','void detectKeypointsScalar(',1)+'\n}\n'
 (target/'basalt_detect_scalar.cpp').write_text(adapted)
 (target/'basalt_detect_entry.cpp').write_text(adapted.replace('void detectKeypointsScalar(','void detectKeypoints(',1))
 source_files=['modules/features2d/src/fast.cpp','modules/features2d/src/fast_score.cpp','LICENSE','debian/copyright','modules/features2d/src/fast.hpp']
 receipt={'status':'source-extracted-uncompiled','algorithm':'actual OpenCV4.10.0+dfsg-5 scalar FAST16, original Basalt grid detector','functions_sha256':{name:digest(body)for name,body in selected.items()},'all_function_body_bytes_exact':True,'native_only_symbol_renames':['detectKeypoints→detectKeypointsExtracted','detectKeypoints→detectKeypointsScalar'],'inactive_original_branches':['CV_SIMD128=0','CV_TRY_AVX2=0','VERIFY_CORNERS=0'],'omitted_unselected_dispatch':['OpenCL','OpenVX','custom HAL','other pattern sizes','FeatureDetector object API'],'storage_adaptation':'bounded Mat/InputArray/KeyPoint/BufferArea surface, explicitly not full OpenCV API','sources_sha256':{name:hashlib.sha256((OPENCV/name).read_bytes()).hexdigest()for name in source_files},'generated_sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in target.iterdir()if p.is_file()},'compiled':False,'runtime_equivalence':'unproven; required default and optimized-disabled native ordered output comparison; ties/ISA differences retained','targetWASM':'not compiled; no ABI/portability qualification'}
 (HERE/'results/detector-extraction.json').write_text(json.dumps(receipt,indent=2)+'\n');return receipt
if __name__=='__main__':print(json.dumps(generate(),indent=2))
