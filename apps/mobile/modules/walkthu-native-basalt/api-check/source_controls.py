#!/usr/bin/env python3
"""Source controls only: no Java/Kotlin execution, native load, or device claims."""
import hashlib,json,pathlib,xml.etree.ElementTree as ET
HERE=pathlib.Path(__file__).resolve().parents[1]
JAVA=HERE/'android/src/main/java/org/walkthu/nativebasalt/NativeBatch.java'
EXPECTED='a423809fbc8c353137cd89fadb3639ae3eda6789b77c6ca87030271cc71fe0cb'
def check():
 assert hashlib.sha256(JAVA.read_bytes()).hexdigest()==EXPECTED,'reviewed-java-byte-identity'
 assert 'System.load' not in JAVA.read_text(),'java-facade-no-autoload'
 config=json.loads((HERE/'expo-module.config.json').read_text())
 assert config['android']['modules']==['expo.modules.walkthunativebasalt.WalkthuNativeBasaltModule']
 service=ET.parse(HERE/'android/src/main/AndroidManifest.xml').getroot().find('application/service')
 ns='{http://schemas.android.com/apk/res/android}'
 assert service.attrib[ns+'exported']=='false' and service.attrib[ns+'process']==':walkthu_vio'
 assert service.attrib[ns+'stopWithTask']=='true'
 gradle=(HERE/'android/build.gradle').read_text()
 assert "if (libs) sourceSets.main.jniLibs.srcDir" in gradle and "orNull ?: ''" in gradle
 assert 'externalNativeBuild' not in gradle and 'download' not in gradle.lower().replace('no download','')
 print('SOURCE_CONTROLS 5/5 (Java identity/no autoload, Expo registration, private process, optional packaging)')
if __name__=='__main__':check()
