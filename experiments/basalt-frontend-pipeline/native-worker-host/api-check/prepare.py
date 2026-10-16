# SPDX-License-Identifier: MIT
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]

def pin(p):
 p=Path(p);return{'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 recipe=Path('/workspace/scratch/indoor-arcore-pose/apps/mobile/modules/walkthu-arcore-pose/api-check/continuation-plan.json');argv=json.loads(recipe.read_text())['commands'][0]['argv'];argv=[v.replace('/runs/03ea7db6-8133-4028-9fe9-a11940f3fe76/tools/','/tools/')for v in argv[:argv.index('-d')]];argv.insert(1,'-XX:ActiveProcessorCount=1')
 at=argv.index('-classpath')+1
 selectedExpo=Path('/workspace/scratch/indoor-native-apk/node_modules/expo-modules-core/android/build/intermediates/compile_library_classes_jar/release/bundleLibCompileToJarRelease/classes.jar')
 selectedAndroid=Path('/workspace/scratch/android-local-apk-delivery/sdk/platforms/android-36/android.jar')
 argv[at]=':'.join(str(selectedExpo)if '/expo-modules-core/'in p and p.endswith('/classes.jar')else str(selectedAndroid)if p.endswith('/platforms/android-36/android.jar')else p for p in argv[at].split(':')if'arcore-classes.jar'not in p)
 sources=ROOT/'apps/mobile/modules/walkthu-vio-assets/android/src/main/java/expo/modules/walkthuvioassets'
 files=[sources/n for n in ['OriginalFlowAssetHttp.kt','OriginalFlowAssetServer.kt','WalkthuOriginalFlowAssetsModule.kt','AssetHttp.kt','VioAssetServer.kt','WalkthuVioAssetsModule.kt']]+[HERE/'OriginalFlowHttpSelfTest.kt']
 deps=[Path(argv[0]),*[Path(p)for p in argv[argv.index('-cp')+1].split(':')],*[Path(p)for p in argv[argv.index('-classpath')+1].split(':')]]
 pins={str(p):pin(p)for p in files+deps+[HERE/'prepare.py',HERE/'run.py',recipe,ROOT/'apps/mobile/modules/walkthu-vio-assets/android/build.gradle']}
 plan={'schema':'actual-original-flow-android-expo-api/v1','whole_cap_s':300,'compile_cap_s':240,'parser_cap_s':10,'parser_checks':24,'argvPrefix':argv,'sources':[str(p)for p in files],'inputs':list(pins.values()),'selectedRuntimeFingerprintNotFullOSAttestation':True,'currentAPKReleaseExpoAPI':str(selectedExpo),'historicalAttemptsRemainFailed':['native-api-fdd9c461-7234-40c4-ad9b-10755aae4b2c'],'change':'typed serialized inspection helper and actual current release Expo API; practical finite two-variant compiler allowance','sdkAPIStubsAuthored':False,'ownBuildConfigGeneratedFromGradleField':True,'moduleOrSensorsExecuted':False,'nativeQualified':False,'expectedManifestSha256':'ba52e1c574a4d8c49000bef3c6023488c53d9f0cc6b36093d98df4d45a6611b4'}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
