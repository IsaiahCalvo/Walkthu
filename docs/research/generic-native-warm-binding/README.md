This is source-only preparation for the next warm guest. No APK, SDK body, stopped disk or large artifact was hashed here; no tests, project/SDK imports, build, emulator or guest ran. The new binder has only been syntax-parsed. `source-only.json` records the small current eleven-file runtime/collector closure, including generic_flow.py and verify_plan.py. The core runtime helpers and building Native checkout were not modified.

The future binder consumes the actual completed build wrapper receipt, its exact terminal record and copied outer exit0 observation, plus the strict inspection output. All three evidence files must have explicit expected hashes and share the same build scope. It then checks the readonly immutable APK's actual bytes/hash, inspected x86_64 identity, actual e5/4f/104e packaged manifests, and fresh SDK=packaged fingerprint. No stale Gradle output or old5a05 APK can become the new artifact binding. fd775 frontend/321a backend/dc47 host/594b software receipt remain distinct from processing a3d0 and actual new APK/fingerprint hashes. The copied outer exit is explicitly host-observed evidence, not independent attestation.

The output is deliberately a nested `walkthu-generic-warm-binding-draft/v1` with release:false/execution_ready:false. It cannot be passed directly to verify_plan.py, which expects a top-level run_id. Core verify_plan.py itself has no release-flag check, so an administrative false flag on its launch schema would not prevent a launch. Root must separately materialize the nested admission plan only after the actual APK and fresh resource/CPU handoff. No new approval mechanism or core runtime change is introduced.

The prospective collector is v6 with six separate results:

1. Actual acquired capture/frame+IMU ACK diagnostics.
2. Existing acquired Basalt Worker/model state.
3. Existing two-frame authored Worker fixture.
4. Existing acquired OriginalFlow659 model/Worker state.
5. Existing four-frame authored OriginalFlow659 wire fixture.
6. New four-frame authored generic321a wire/context/disposal fixture.

The two new generic CLI hashes are104e9568f99b5592304338d3ce04fd990746908dbce14d4548be850dc69b65d9 and a3d0b22352b352b59b882331a3dd7eb296e89a1cfd978702e341dd1da0107d30. Generic success requires its own37-field marker, actual contexts/results, disposal/Worker termination/asset-stop observations and existing900ms/frame plus250ms heartbeat limits. Older five-lane results cannot qualify this lane. Acquired models may correctly remain unknown on the emulator; authored wire success gives no camera calibration, acquisition-clock, heading or physical pose authority.

Warm reuse preserves the original11173-byte manifest86fd3e57… and its immutable forensic disks. Six relative QCOW/base disk files are preseeded directly into the owned private8GiB logical tmpfs, with1GiB allocated cap; no parent/tmp clone or hardlink. Source hashes/QCOW relationships and read-only binding are checked again by existing reuse_avd.py. Neither prior structure validation nor a staged APK implies a restored Android guest. The original restoration_ready:false remains. No RAM snapshot is claimed.

Existing PackageManager logic remains mandatory: check actual service readiness, installed base APK path/hash and existing pushed APK hash before choosing skip/transfer/install/update. Skip install only for actual new APK equality; replace only the explicitly permitted old owned5a05 APK. A pending old install is unknown. Require actual terminal install Success where installation occurs, then recheck exact installed bytes. No receipt-time/acquisition-time mapping or install-state inference is added.

Bounds stay unchanged: admission120s, preseed+boot1800s, package900s, six-lane collection900s, failure diagnostics60s, existing cleanup/quarantine/finite300s FD hold within4245s phase sum,4290s outer TERM and20s KILL grace. Adding the sixth lane does not extend the900s app allowance. The prospective memory forecast retains private copy660180992bytes +new writes256MiB +QEMU4.25GiB +other128MiB under15GiB; fresh maximum baseline is strictly below10479890432bytes. This is a sampled estimate, not reserved RAM. Parent/tmp minimum remains576MiB for logs/reserve only; final dirty-copy failure/finite FD hold must remain explicit without losing the original forensic source. No resource admission is claimed now.

After the actual build is terminal and inspected, root can invoke the source binder with fresh owned paths:

```sh
<exact-pinned-python> prepare.py --receipt <actual-wrapper-receipt> --receipt-sha256 <sha> --terminal <saved-terminal-json> --terminal-sha256 <sha> --observed-outer-exit 0 --inspection <same-run-inspection> --inspection-sha256 <sha> --quarantine-manifest <original-immutable-manifest> --run-id <fresh-owned-id> --output <new-draft-json>
```

That command only binds evidence; it does not launch a guest. Later, after explicit root resource/CPU release, root writes the nested admission_plan as a new exact plan and records its new SHA. The executable handoff uses the existing pinned interpreter and root current experiments/android-cloud-runtime/verify_plan.py. That mandatory admission rechecks all434 actual SDK/image entries, tools, current v6 source closure, new APK and original manifest, with its existing120s cap; the old434-file verification is an expected-input index, not a borrowed fresh success. No automatic retry or new cold boot is proposed.

Actual artifact binding is now complete, with no guest launch. `actual-draft.json` SHAde07fdfe23f1e2703f513079da408e39bb817493e21b51b0c01090c5c1bb58d7 binds the readonly58,695,471-byte APK41ee745902d2d35be042714bc0618a05da66c232d5563ab2de680912186a5178 and fingerprint f61096cb12f90d1274847e640c783d0c68c01671. Streaming APK hash, all three packaged manifest hashes, positive same-scope receipt/strict inspection and original11173-byte quarantine metadata hash passed in0.274215s observed tool wall time. The binder used only the standard library and read no disk bodies or SDK binaries.

Root's actual terminal object was serialized from session67807 stdout and its actual exit0 observation; adjacent copied provenance states that this is not a byte-exact stdout stream or runner-created terminal file. Exact terminal hash385e8fe5… and receipt hashbd29cb7b… are retained. Original snapshot/quarantine remains unchanged and unqualified. The434 SDK entries and their old expected hashes are carried forward only as the mandatory future admission index. The draft remains nested/release:false/execution_ready:false and has no fresh resource admission or guest authorization.
