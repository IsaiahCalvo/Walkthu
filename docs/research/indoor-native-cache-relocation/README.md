The83 preserved generated React Native ELF outputs were relocated byte-exactly
from tmpfs to independent overlay files; the original logical directory now
resolves through a symlink. This is resource relocation, not a new build, loader,
APK qualification, source change, hardlink or deduplication.

Old logical path:
`/tmp/walkthu-preserved-native-intermediates-2000/merged_native_libs/release/mergeReleaseNativeLibs/out/lib`

New physical directory:
`/workspace/scratch/walkthu-preserved-merged-native-libs-20261016`

The first metadata admission found295528972B(83regularELFs), over the original
200MiB limit; it held before copy/full hashing/unlink. Root prospectively amended
the whole-directory cap to320MiB, retaining a128MiB overlay reserve. That original
HOLD remains recorded. Mono and Tracking explicitly confirmed inactive native
writers/no current pins; Gradle remained held. The historical4a7276d4 whole-parent
preservation ledger is bound separately and is not misrepresented as a current
leaf hash after subsequent Gradle updates.

Actual execution passed16.334688s/180 including the mandatory post-receipt clock,
onCPU0. Files were copied by1MiB userspace reads/writes into new exclusive files,
then fsynced with mode/mtime restored. Full source pre/post hashes matched, all
logical destination paths/hash/size/mode/mtime matched, source and destination
inodes differed and all file link counts were1. Fresh readable process references
were absent both before copy and cutover; the UID0 infrastructure exceptions are
explicit UNKNOWN, not a global FD claim.

A same-tmpfs atomic rename-exchange replaced the old directory with a prepared
symlink while retaining the original directory beside it for rollback. All83
logical old-path hashes and original hashes were rechecked before any source
unlink. Only then were the verified83 originals removed; no extra file was swept.
The final destination inventory matched again. The original NativeAPK parent
`build/intermediates` symlink retains its exact target and lstat identity; cxx,
SDK/WASM/AVD/raw data and unrelated caches remain untouched. Each independent
future Gradle output can change without a hardlinked cxx/source cache changing.

Overlay free562049024→266330112B (above128MiB throughout checked chunks/phases).
Tmp free910704640→1206218752B (+295514112B); observed shmem decreased by295514112B.
Concurrent anon/kernel growth made conservative anon+shmem+kernel increase from
10779942912→10872754176B, so this is not a net conservative-memory reclaim claim.
OOM counters stayed0. A fresh quiet baseline/admission is required before guest
or build work; the relocation does not waive their caps.

The foreground tool returned0; no compiler/loader/Gradle was launched. A separate
post-exit kernel process-group absence snapshot was not recorded. The script's
only child was synchronously awaited Git metadata. Mono has the exact new alias
and must re-freeze resolved inputs for a future build; root owns Gradle release.
All inventories and mandatory terminal/receipt bindings are under actual/.
