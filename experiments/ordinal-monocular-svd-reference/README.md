# SAME authored matrix: old JSfeat versus cached NumPy SVD

SOURCE ONLY / UNRUN. No initializer,37 controls, camera, sensor, public dataset/reference or OpenCV is executed. The original failing38×9 homography design matrix is the exact retained4082B artifact, SHA fc37bf47018769029d97f7383a4f32f92d4e4bdb41b62ff8d63992baeb8dce7d. This harness neither regenerates it nor modifies the old adapter/vendor/gates. Its body is not read during source preparation; the future worker verifies its exact bytes before and after execution.

`direct.mjs` invokes the original licensed JSfeat vendor directly with precisely the old matrix allocations and options0. It saves the entire full38×38 U,9 singular values and9×9 V (columns, not Vt) privately and durably seals the body. Only after that stage exits0 does the cached NumPy2.2.6 process start. That process verifies the existing JS factor seal before opening SAME A, runs genuine np.linalg.svd(full_matrices=True), and seals the NumPy factors before calculating diagnostics.

Report active first9 U-column orthogonality, all9 V-column orthogonality, full38×9 reconstruction (relative Frobenius/max absolute), each singular value and scaled error, and sign-invariant smallest right-vector angle. The normalized NumPy smallest singular gap is reported; at gap<=1e-8 the direction is explicitly not uniquely qualified. FullU38 orthogonality and the unused-complement worst pair are reported separately. The original1e-4 arithmetic gate is recorded unchanged. Diagnostic completion does not erase the old fullU failure or qualify the initializer. No scale/rotation fit, threshold tuning, portable thin-factor correction, map or physical pose claim occurs.

Exact cached Node22/Python/NumPy selected runtime file hashes are copied from reviewed metadata and are verified inside the bounded worker before AND after. No tool/library bodies were hashed during source preparation. The selected native files are not a complete transitive DSO/OS/ABI attestation. Node gets heap128MiB and unlimited virtual AS; NumPy gets2GiB virtual AS, neither an RSS estimate. One BLAS/OMP/MKL/BLIS thread is forced with a clean child environment. Both numerical children inherit the owned job group, and the reviewed v4 owner tracks scoped actual identities and cleans up before publication.

The owner is a small explicit port of the exact reviewed controls runner: CPU1→2, own256→512MiB growth estimate, budgets50/4/4/2→35/4/4/2 (45s whole), output16→8MiB/file8→2MiB and added plan drift equality. It preserves original scoped /proc+boundedps fallback, v4 owner byte pin, fresh one-shot claim, OOM/disk/resource guards and actual phase observations. The only v4 bootstrap port remains mkdir(parents=True), byte-anchored. Live tmp floor512MiB/workspace128MiB, initial384MiB, shared anon+shmem+kernel15GiB, sample0.5s, own512MiB plus an explicit ROOT joint future-growth reservation. Resource estimate is not a kernel quota. All matrices/factors are workspace external, total8MiB/file2MiB; no raw matrices enter Git.

After ROOT reviews the exact plan SHA and fresh joint resources, the prospective command is:

```sh
timeout --signal=TERM --kill-after=5 50 taskset -c 2 PYTHON -B SOURCE/run.py \
 --execute --plan SOURCE/plan.json --sha256 PLAN_SHA \
 --other-growth-bytes ROOT_BYTES --reserve-basis ROOT_BASIS
```

SOURCE/PYTHON/output are exact plan paths. Work35s includes all source/tool/matrix pre/post guards and both numerical children (JS10s, NumPy15s). Cleanup4/publication4/tail2 gives inclusive45s; external50s timeout can never make a late attempt pass. Actual caller tool exit0/whole<45 plus owner receipt/terminal, source holds, disk/OOM guards and actual groups/adopted absence are still required. No execution is authorized by released:false. Failures remain preserved; no blind retry or old37 rerun.

MIT authored harness; original JSfeat MIT license is pinned and retained at the protected vendor source; NumPy BSD-3-Clause notices remain in its existing cached installation. No runtime binaries are copied or downloaded.
