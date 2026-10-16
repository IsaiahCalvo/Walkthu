Root authorized one normal Git sparse conversion of the old NativeAPK source
worktree after the frozen21cone/source plan. It passed42.727153s/120; no force,
manual file deletion, checkout, build, guest or package installation occurred.

HEAD and refs/heads/feature/indoor-native-apk remain exactly
fbc1b8a7cbf90ec41683e11343ae091528bf7bfa. All1816 retained tracked files preserve
SHA256 and metadata.4606 excluded tracked files are now unmaterialized; their
exact inventories/hashes and complete original Git history remain retained.
All631 untracked and44618 ignored paths were admitted inside positive cones,
including the four module android/build directories, .env/.expo/generatedAndroid
and root/mobile/shared dependencies. Environment contents were not read.

Explicit rootnode_modules inclusion is necessary: normal sparse conversion may
remove ignored-only directories outside its positive patterns. This plan also
keeps fullmobile/shared, workspace metadata via apps/web/scripts, source-required
runtime scopes from current root build.py, reaping/transport/builder helpers,
and future generic/native-quality cones absent in oldfbc. Fullpipeline is retained
conservatively. Builder direct files and its ignored __pycache__ remain, while
historical tracked results are available from Git. The4future cones do not assert
that the old source already includes the new runtime.

Before and after, all generated/dependency-cache metadata snapshots match exactly
(full external snapshots are pinned adjacent). Required module/dependency aliases
and the original NativeAPK intermediates/relocated83ELF alias retain exact lstat
and target identities. These are metadata checks, not a new full cache-byte hash.
No readable reference or inbound alias into removed paths was observed before
operation; sameUID0 infrastructure PIDs221/274 remain UNKNOWN. No global FD
absence is claimed. Mono/Tracking reported no olddocs/web/experiment input pins;
root's active plans read its current root, not these old scopes.

Actual free-space observations and conservative/OOM state are in results.json.
The estimate was73965568 allocatedB, about70.5MiB, not80MB. Concurrent writes and
freed directory blocks affect the actual delta; no future reservation is claimed.
Source+generated metadata hashing only ran onCPU4. No unrelated caches, SDK,
WASM, AVD or raw data were removed. Some full external metadata proofs consumed
/tmp space and are intentionally retained.

This oldfbc checkout is now suitable for a later guarded latest-source update,
not already a latestAPK. Root must finish/import actual runtime changes, sync
qualified source/assets, refreeze the real sparse build footprint, and execute
normal Metro/Gradle checks under fresh resource admission before claiming it.
This sparse profile targets APK build/Metro reuse, not a full web/mobile test gate;
full verification remains on root's complete application checkout.
