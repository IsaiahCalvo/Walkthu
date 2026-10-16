This is an actual SOURCE/INPUT binding, not a build or resource admission. The Native checkout was clean at0d38aa9d8a91299c8c539b19b07f8a4745f1b66d. The only exempt untracked source paths are the four generated module build directories literally declared by the fixed wrapper; tracked changes inside those directories remain forbidden. Existing intermediates and relocated ELF aliases were observed intact and were not altered.

The stdlib-only binder streamed434,700,598bytes in3.050301s onCPU0:504 immutable packaging source files,54 tool/helper entries, and27 external asset files. It verified every body in the7-file legacy namespace,8-file OriginalFlow namespace and9-file generic namespace, plus all three exact manifests. fd775/321a/dc47/594b/a3d0 roles match actual source and verified manifest bodies. No inputs were missing from the sparse checkout. The actual Python is `/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12`.

`bind.py` imports only the standard library. It parses current build.py and evaluates only its pure source inventory function with stdlib Path/digest globals; it never imports a project helper or invokes main, transport, prebuild, Gradle, SDK utilities or a guest. AST local-import resolution binds all eight Python build/inspection helpers, including reaping.py and transport.py. Actual SDK utility sources, CLI entries/package metadata, Java/JVM/JDK metadata, Gradle launcher, NDK/compiler metadata, CMake/Ninja, Android platform/build tools and certificate-store bodies are pinned. This selected-tool closure is not a hash of every JDK/Gradle/dependency cache member. Package-lock and all packaging source files remain independently bound.

`plan.unreleased.json` has release:false. Initial SHA9ba4f8ffa2710f260bb60fda8a5077aa9adb0abe48fddf633afe5a1ed6fa7acf binds root wrappercb8f3f92. A copied exact wrapper preserves those historical bytes. A later, separately recorded dotenv amendment must bind the actual root37b0ae52 wrapper before release; the old plan must not be overwritten without history. No .env file or secret value was read or recorded. The resource observation is explicitly stale for future launch and does not admit execution while the root full gate is active.

After final wrapper binding and root resource/CPU release, root can create a separate released copy (true changes the plan hash), then execute:

```sh
/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 /workspace/scratch/indoor-runtime/docs/research/generic-native-apk-build/run.py --plan <exact-released-copy> --plan-sha256 <new-exact-sha256>
```

Prebuild180s/no-clean, cached build900s, strict inspection120s requiring selftest/original/generic, fresh SDK fingerprint180s and immutable copy retain their existing phase/whole bounds. Actual fingerprint must be fresh SDK=generated=packaged. No guest, acquired-camera, physical-calibration or position claim follows from this input binding.
