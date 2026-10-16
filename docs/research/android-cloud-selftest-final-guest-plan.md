# Final OriginalFlow APK guest run

The run plan binds the actually inspected immutable5a05 APK,56,395,198 bytes, with refreshed60df runtime fingerprint. Cloud runner24944 remains byte-identical to the88-control source. Current selected emulator/ADB/QEMU/kernel/ramdisk/config bytes match the earlier verified extraction hashes. The large system/vendor image hashes are explicitly recorded as extraction identities, not falsely described as freshly rehashed; optional stopped-AVD retention records their actual later hashes.

The next run is cloud35-original-flow-runtime20-v1: CPU0, boot1800s, smoke600s, cleanup15s and optional stopped-AVD retention120s. It uses the existing source-backed optional previously-unset debug timeout multiplier20, isolated loopback namespace, private ADB state, software TCG and bounded1GiB writable AVD. All prior boot failures remain failed. No changed APK or wrapper is silently substituted.

Launch waits for the already running final480-only native wrapper to end and its owned children to be absent. This chooses sequential admission instead of overlapping another compiler with the guest. Immediately before launch, remeasure anon+shmem+kernel, OOM counters and tmpfs space; baseline plus2560MiB guest,1GiB AVD and128MiB logs must fit the existing15GiB engineering estimate. The existing command/boot guards retain actual OOM changes and estimate-limit failures. No timing, model or success predicate is relaxed.

Five results stay distinct: acquired camera frame/IMU ACKs, acquired old Worker, authored old Worker, acquired OriginalFlow, authored OriginalFlow. Missing native calibration/timing remains UNKNOWN and cannot be supplied by the authored packet model. An authored wire pass cannot confer metric pose, physical floor/up, walking heading or camera hardware qualification. Real markers, actual disposal and independent frame/IMU ACKs are required for their respective scopes.

The JSON plan contains exact argv, code hashes, selected tool identities and source/extraction references. No guest has started as of this plan checkpoint. A successful process start is not a self-test result.
