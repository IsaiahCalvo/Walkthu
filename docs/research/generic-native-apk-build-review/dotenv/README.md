The SDK-override rejection runs before child Expo processes. Those children can
normally load project dotenv files later. No dotenv values were inspected, and
this review makes no claim that any preserved dotenv contains an override.

Installed `@expo/env/build/index.js:64–65` uses boolish EXPO_NO_DOTENV. Its
getEnvFiles:84–86 and parseEnvFiles:113–115 return before file reads when disabled;
legacy load:269–273 also returns immediately. CLI prebuildAsync:87 and
configAsync:119 call utils/nodeEnv.loadEnvFiles:104–112, which delegates to
loadProjectEnv. The SDK fingerprint subprocess ExpoConfigLoader:25 uses legacy
load; ExpoConfig:27 and utils/SpawnIPC preserve inherited environment. The Gradle
ExpoUpdatesPlugin CreateUpdatesResourcesTask:75–94 invokes the same SDK utility
without replacing its environment. The existing build.py copies its inherited
environment when launching Gradle. These paths support a single prospective
wrapper environment pin across prebuild, build SDK and independent fresh SDK.

The wrapper now forces EXPO_NO_DOTENV=1 after inherited and declared environment
merges. This affects only this isolated self-test orchestration. App code,
production defaults, build.py, original caps and SDK code remain unchanged.
All fifteen previous controls run unchanged; four new authored environment cases
check default, inherited0, declared0 and both0. No SDK entry or environment loader
was executed, no dotenv was read, and no APK/guest result is claimed. Earlier
source/results/publication remain historical and are not rewritten.
