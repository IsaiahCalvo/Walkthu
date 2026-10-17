Level1 producer and guest boundary
=================================

The new signed dual APK is 23b31e661ab066d416b5a9250ae5c38dc3e4f7cb475d0623217946dfd984c57d. It has not run on Android yet. No Level1 proof exists. `level1_audit.py` is a pure host validator, and `publish_level1.py` is an executable postprocessor of genuine actual Android observations. Neither is added to the guest runtime source closure or changes the signed APK, original runtime, SDK, production registry or V2 Service gate.

Publication requires a PASS of the whole actual guest, including both instrumentation lanes, original-source postchecks and owned-process cleanup. The host validates the raw direct journal again against the independently pinned APK fixture. The exact raw journals and logcat stay outside Git. A failed whole run preserves its evidence but produces no successful Level1 certificate.

After the genuine guest's tool terminal, the root agent records `walkthu-dual-guest-tool-observation/v1` with actual tool exit/wall/declared bound, `final_owned:[]`, `remaining_groups:[]`, actual observed owned-group absence, and the exact outer, inner receipt, plan and APK SHA values. The postprocessor requires the independently pinned bytes of that observation; it does not infer tool exit from the app's success marker. It also independently observes absence of the recorded inner/outer process identities and all inner owned groups. EPERM or an unknown identity fails closed.

Run the postprocessor from this directory using the pinned Python interpreter, with these required arguments:

```
--run-root NEW_RUN_ROOT
--plan PLAN --plan-sha256 EXACT_PLAN_SHA
--root-tool ACTUAL_ROOT_OBSERVATION --root-tool-sha256 EXACT_OBSERVATION_SHA
--outer NEW_RUN_ROOT/outer.json --outer-sha256 EXACT_OUTER_SHA
--receipt NEW_RUN_ROOT/receipt.json --receipt-sha256 EXACT_RECEIPT_SHA
--apk NEW_DUAL_APK --apk-sha256 23b31e661ab066d416b5a9250ae5c38dc3e4f7cb475d0623217946dfd984c57d
--output NEW_EXTERNAL_WORKSPACE_PUBLICATION_DIRECTORY
```

The output is owner.json, tool.json, proof.json, binding.json and a final publication.json index. The index pins each of the four files and does not assert its own publisher exit. The proof schema is `walkthu-native-batch-v2-android-jni-proof/v1`; binding schema is `walkthu-V2-Service-Level1-binding/v1`. This exactly targets the prospective consumer in `experiments/native-basalt-v2-service-smoke/level1.py` (Physical review checkpoint 1fe95bac and later source controls). The owner scope is `actual-whole-guest-owner`; its actual wall includes boot and must be within its original declared whole bound, at most3990 seconds. Tool scope is `actual-direct-instrumentation-command`; its actual wall comes from the actual direct ADB command interval and must be at most900 seconds. Both record the actual whole guest exit separately. Successful direct JNI cannot promote a failed ABI1/whole-guest run.

Only public hashes, counts, statuses and the guest process ID enter the proof. Original native reply and witness hashes use their original UTF8 bytes. Context and registration object hashes use UTF8 JSON sorted keys, comma/colon separators, no ASCII escaping and no nonfinite numbers; their ordering-independent digests do not replace the raw journal SHA. The owner token is hashed from its actual UTF8 bytes. The model declaration digest is the original sealed declaration file SHA; it is not the JSONObject reserialization digest. No coordinates, affines, source timestamps or owner tokens enter these files.

Clocks remain separate: runtime command `host_start_ns/host_end_ns` are cloud Linux monotonic time; misleadingly named direct-journal `host_before_ns/host_after_ns` are Android guest `SystemClock.elapsedRealtimeNanos`; native diagnostic emission/receipt times are the Android native process's `std::chrono::steady_clock`; fixture source timestamps keep their original source epoch. No mapping is inferred. File identities attest actual extracted regular files, not mapped pages, package/hardware attestation or physical accuracy. Level1 is direct JNI only; V2 Service/Binder and production availability require their own subsequent proof.

`observe_publisher.py --caller-directory ACTUAL_GUEST_CALLER_DIRECTORY --expected-guest-observation-sha256 ACTUAL_OBSERVATION_SHA --expected-plan-sha256 EXACT_REVIEWED_PLAN_SHA` is the separate metadata-stage caller after the genuine guest has terminated. It independently launches the real postprocessor under a120-second/256MiB cap, observes its actual terminal, pins/rechecks the final index and all four produced files, verifies its source pins and owned group absence, and writes `walkthu-native-v2-android-proof-publisher-tool/v1`. Package admission must require the actual successful observer and index as well as the Level1 triplet; a partially written output or a source-only authored fixture cannot release it. All observer outputs use a new workspace external directory. The top `android_api` comes from the actual Android Build API in the loaded identity journal and the independently retained guest-api command output, and never from compileSDK.
