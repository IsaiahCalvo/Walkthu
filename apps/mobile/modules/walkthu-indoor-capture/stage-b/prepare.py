#!/usr/bin/env python3
"""Source-only prepared external real-API harness; do not run without Stage B lease."""
import hashlib,json,pathlib,shutil,sys
HERE=pathlib.Path(__file__).resolve().parent
SOURCE=HERE.parent/'android'
INSTALLED=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules')
DEST=pathlib.Path(sys.argv[1]) if len(sys.argv)==2 else pathlib.Path('/workspace/scratch/walkthu-android-api-compile')
if len(sys.argv)>2:raise SystemExit('One external destination only')
if not (DEST.resolve().is_relative_to(pathlib.Path('/workspace/scratch/walkthu-android-stage-b/runs')) or DEST==pathlib.Path('/workspace/scratch/walkthu-android-api-compile')):raise SystemExit('External destination ownership')
if DEST.exists():raise SystemExit('Refuse existing harness; preserve earlier attempt')
DEST.mkdir(parents=True)
receipt={'state':'preparing','scope':'actual Java/Kotlin source API compile; C++/APK/runtime excluded','copied':[]}
def record(source,target):
 data=source.read_bytes()
 if sum(row['bytes'] for row in receipt['copied'])+len(data)>16777216:raise RuntimeError('source-copy cap before write')
 target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
 receipt['copied'].append({'source':str(source),'target':str(target.relative_to(DEST)),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
for source,target in [('settings.gradle','settings.gradle'),('build.gradle','build.gradle'),('core-api.gradle','core-api/build.gradle')]:record(HERE/source,DEST/target)
for source,name in [(INSTALLED/'@react-native/gradle-plugin','react-native'),(INSTALLED/'expo-modules-core/expo-module-gradle-plugin','expo-module')]:
 for file in sorted(source.rglob('*')):
  relative=file.relative_to(source)
  if any(part in ['node_modules','.gradle','build','.git'] for part in relative.parts):continue
  if file.is_symlink():raise RuntimeError('Plugin symlink requires explicit review')
  if file.is_file():record(file,DEST/'plugins'/name/relative)
 if sum(row['bytes'] for row in receipt['copied'])>16777216:raise RuntimeError('source-copy cap')
# Node resolution is required by the actual Expo Gradle helper; no source app manifest is written.
(DEST/'node_modules').mkdir()
(DEST/'node_modules/react-native').symlink_to(INSTALLED/'react-native',target_is_directory=True)
properties={
 'walkthuCaptureSource':str(SOURCE),'walkthuExpoCoreSource':str(INSTALLED/'expo-modules-core/android'),
 'org.gradle.workers.max':'1','org.gradle.parallel':'false','org.gradle.daemon':'false',
 'org.gradle.java.installations.auto-download':'false','android.builder.sdkDownload':'false','android.useAndroidX':'true',
 'org.gradle.jvmargs':'-Xmx1536m -Dfile.encoding=UTF-8','kotlin.compiler.execution.strategy':'in-process'
}
(DEST/'gradle.properties').write_text(''.join(f'{key}={value}\n' for key,value in properties.items()))
receipt.update(state='prepared-not-executed',command=['<verified-Gradle9>/bin/gradle','--no-daemon','--max-workers=1',':walkthu-indoor-capture:compileDebugKotlin',':walkthu-indoor-capture:compileDebugJavaWithJavac'],jdk='verified-official-JDK17-via-JAVA_HOME',sdk='verified-platform36-buildtools36-via-ANDROID_HOME')
(DEST/'prepare-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(DEST/'prepare-receipt.json')
