// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.app.Activity
import android.app.Instrumentation
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.system.Os
import org.json.JSONObject
import org.walkthu.nativebasalt.NativeBatchV2
import java.io.File
import java.nio.ByteBuffer

/** Level1 only: actual JNI in this instrumentation process, no Service gate.
 * All original native/witness bytes and input joins stay in app-private output. */
class DirectV2Smoke : Instrumentation() {
  override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
  override fun onStart() {
    val result = Bundle()
    val journal = File(targetContext.filesDir, "native-v2-direct-private.jsonl")
    var stage = "fresh-private-journal"
    var handle = 0L
    var jniCalls = 0
    var emissions = 0
    var witnesses = 0
    var destroyed = false
    fun record(kind: String, value: JSONObject) {
      journal.appendText(JSONObject().put("kind", kind).put("value", value).toString() + "\n")
    }
    fun response(operation: String, invoke: () -> ByteArray): JSONObject {
      stage = operation
      val before = SystemClock.elapsedRealtimeNanos()
      val raw = invoke(); jniCalls++
      val after = SystemClock.elapsedRealtimeNanos()
      val parsed = NativeWire.json(raw, NativeWire.MAX_REPLY)
      record("native-original", JSONObject().put("operation", operation)
        .put("reply_utf8", NativeWire.text(raw)).put("reply_sha256", NativeWire.sha(raw))
        .put("host_before_ns", before.toString()).put("host_after_ns", after.toString()))
      return parsed
    }
    try {
      check(!journal.exists())
      check(Build.SUPPORTED_64_BIT_ABIS.contains("x86_64"))
      stage = "authored-witness-reader-controls"
      val authoredRejects = V2WitnessChecks.authoredControls()
      check(authoredRejects == 15)
      record("authored-reader-controls-not-native-proof", JSONObject().put("rejected", authoredRejects))
      val test = NativeWire.json(targetContext.assets.open("smoke-case.json").use { it.readBytes() }, 2 * 1024 * 1024)
      check(V2WitnessChecks.text(test, "schema") == "walkthu-android-public8-smoke/v1")
      check(V2WitnessChecks.text(test, "case_sha256") == BuildConfig.SMOKE_CASE_SHA256)
      val frames = test.getJSONArray("frames"); check(frames.length() == 8)
      stage = "fixed-extracted-ELF-load"
      val (library, runtime) = DirectElf.load(targetContext)
      record("loaded-extracted-identities", JSONObject().put("library", library.journal()).put("runtime", runtime.journal())
        .put("source_receipt_sha256", BuildConfig.SMOKE_V2_RECEIPT_SHA256)
        .put("facade_sha256", BuildConfig.SMOKE_V2_FACADE_SHA256)
        .put("api", Build.VERSION.SDK_INT).put("process_id", Process.myPid())
        .put("ABI", "x86_64").put("Service_or_Binder_exercised", false))
      stage = "model-input-decode"
      val input = test.getJSONObject("create")
      val declaration = input.getJSONObject("declaration")
      val calibration = NativeWire.base64(V2WitnessChecks.text(input, "calibrationBase64"), 65536)
      val config = NativeWire.base64(V2WitnessChecks.text(input, "configBase64"), 65536)
      stage = "model-calibration-hash"
      check(NativeWire.sha(calibration) == V2WitnessChecks.text(declaration, "calibration_sha256"))
      stage = "model-config-hash"
      check(NativeWire.sha(config) == V2WitnessChecks.text(declaration, "config_sha256"))
      stage = "model-parent-create"
      val modelParent = ModelDirectory.prepare(targetContext.noBackupFilesDir, "standalone-v2-models", fresh = true) {
        stage = "model-parent-permissions"
        Os.chmod(it.path, 448)
        stage = "model-parent-postcheck"
      }
      stage = "direct-create"
      handle = NativeBatchV2.create(modelParent.path, calibration, config, declaration.toString().toByteArray(Charsets.UTF_8)); jniCalls++
      check(handle > 0)
      val created = response("creation") { NativeBatchV2.creation(handle) }
      check(V2WitnessChecks.text(created, "status") == "created")
      check(V2WitnessChecks.text(created, "native_runtime_contract") == "walkthu-native-jni-batch/v2")
      check(created.get("fresh_private_service_process_required") == true)
      val context = created.getJSONObject("native_context")
      check(context.keys().asSequence().toSet() == setOf("schema", "trust_boundary", "artifact_sha256", "calibration_sha256",
        "config_sha256", "image_processing_identity", "processing_implementation_sha256", "profile_restart_key",
        "source_clock", "clock_epoch", "frame_epoch", "source_vector_frame", "process_id", "owner_token", "native_qualified",
        "physical_accuracy", "sensor_to_host_mapping", "camera_imu_mapping_qualification", "private_service_process_attestation",
        "elf_identity_scope", "processing_qualification", "processing_hash_scope"))
      check(V2WitnessChecks.text(context, "schema") == "walkthu-owned-native-model-context/v1")
      check(V2WitnessChecks.text(context, "trust_boundary") == "owned-native-process-verified-model-copies")
      check(V2WitnessChecks.text(context, "artifact_sha256") == library.hash)
      check(V2WitnessChecks.integer(context.get("process_id"), 1) == Process.myPid().toLong())
      check(Regex("[0-9a-f]{32}").matches(V2WitnessChecks.text(context, "owner_token")))
      check(context.get("native_qualified") == false && context.isNull("physical_accuracy")
        && context.isNull("sensor_to_host_mapping") && context.isNull("camera_imu_mapping_qualification")
        && context.isNull("private_service_process_attestation"))
      check(context.isNull("processing_qualification"))
      check(V2WitnessChecks.text(context, "elf_identity_scope") == "dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation")
      check(V2WitnessChecks.text(context, "processing_hash_scope") == "caller-declared-external-processing-source-not-runtime-code-attestation")
      val scopeKeys = listOf("source_clock", "clock_epoch", "frame_epoch")
      for (key in scopeKeys + listOf("source_vector_frame", "image_processing_identity", "processing_implementation_sha256",
          "profile_restart_key", "calibration_sha256", "config_sha256")) {
        check(V2WitnessChecks.text(context, key) == V2WitnessChecks.text(declaration, key))
      }
      val registration = ContinuityChecks.fresh(created, context, declaration)
      val contextUtf8 = context.toString(); val registrationUtf8 = registration.toString()
      val scope = NativeWire.Scope(V2WitnessChecks.text(declaration, scopeKeys[0]),
        V2WitnessChecks.text(declaration, scopeKeys[1]), V2WitnessChecks.text(declaration, scopeKeys[2]))
      var priorEmission = -1L
      for (index in 0 until frames.length()) {
        val frame = frames.getJSONObject(index)
        val submit = frame.getJSONObject("submit"); scope.check(submit)
        val width = NativeWire.integer(submit, "width", 64, 320)
        val height = NativeWire.integer(submit, "height", 64, 240)
        val stride = NativeWire.integer(submit, "rowStride", width, 16384)
        val gray = NativeWire.base64(V2WitnessChecks.text(submit, "grayBase64"), 307200)
        check((height - 1L) * stride + width <= gray.size && submit.get("sourceValid") == true)
        val ordinal = NativeWire.ns(V2WitnessChecks.text(submit, "ordinal")); check(ordinal == index.toLong())
        val sourceNs = V2WitnessChecks.text(submit, "sourceNs"); val sourceLong = NativeWire.ns(sourceNs)
        val captureId = V2WitnessChecks.text(submit, "captureId")
        val packed = ByteArray(width * height)
        for (row in 0 until height) System.arraycopy(gray, row * stride, packed, row * width, width)
        // Freeze ALL input expectations and independent owned packed-gray hash
        // BEFORE native submit, rather than deriving anything from diagnostics.
        val expected = V2WitnessChecks.Expected(contextUtf8, registrationUtf8, sourceNs, captureId,
          index, width, height, stride, NativeWire.sha(packed))
        record("independent-pre-submit-input", JSONObject().put("ordinal", index).put("source_ns", sourceNs)
          .put("capture_id", captureId).put("packed_gray_sha256", expected.packedGraySha256)
          .put("source_provenance", submit.getJSONObject("sourceProvenance")))
        val direct = ByteBuffer.allocateDirect(gray.size); direct.put(gray); direct.flip()
        val grid = NativeWire.grid(submit)
        val submitted = response("submit") { NativeBatchV2.submit(handle, sourceLong, ordinal, width, height, stride,
          direct, captureId, true, scope.source, scope.clock, scope.frame, grid.times, grid.values) }
        check(V2WitnessChecks.text(submitted.getJSONObject("backend_reply"), "status") == "waiting-imu")
        val witness = V2WitnessChecks.read(submitted, expected); witnesses++
        val pump = frame.getJSONObject("pump"); scope.check(pump); val later = NativeWire.grid(pump)
        val pumped = response("pump") { NativeBatchV2.pump(handle, scope.source, scope.clock, scope.frame, later.times, later.values) }
        V2WitnessChecks.pump(pumped, expected, witness)
        val emitted = pumped.getJSONObject("backend_reply")
        check(V2WitnessChecks.text(emitted, "status") == "emitted")
        val diagnostic = emitted.getJSONObject("diagnostic_output"); val expectedOutput = frame.getJSONObject("expected")
        for (key in listOf("target_ns", "capture_id", "consumed_imu_ns")) {
          check(V2WitnessChecks.text(diagnostic, key) == V2WitnessChecks.text(expectedOutput, key))
        }
        check(V2WitnessChecks.text(diagnostic, "target_ns") == sourceNs && V2WitnessChecks.text(diagnostic, "capture_id") == captureId)
        val consumed = NativeWire.ns(V2WitnessChecks.text(diagnostic, "consumed_imu_ns"))
        check(later.times.isNotEmpty() && consumed == later.times.last() && consumed > sourceLong && consumed <= sourceLong + 10000000L)
        check(ContinuityChecks.same(diagnostic.getJSONObject("native_context"), context))
        for (key in scopeKeys) check(V2WitnessChecks.text(diagnostic, key) == V2WitnessChecks.text(declaration, key))
        check(diagnostic.get("finite") == true && V2WitnessChecks.integer(diagnostic.get("revision")) == 0L)
        val emission = NativeWire.ns(V2WitnessChecks.text(diagnostic, "emission_steady_ns"))
        check(emission > priorEmission && emission <= NativeWire.ns(V2WitnessChecks.text(diagnostic, "receipt_steady_ns")))
        priorEmission = emission
        check(diagnostic.get("native_qualified_position") == false && diagnostic.isNull("sensor_to_host_mapping") && diagnostic.isNull("physical_up_qualification"))
        ContinuityChecks.emission(diagnostic, registration, expectedOutput, index)
        emissions++
      }
      val closed = response("close") { NativeBatchV2.close(handle) }
      check(V2WitnessChecks.text(closed, "status") == "destroyed")
      ContinuityChecks.retirement(closed.getJSONObject("continuity_retirement"), registration,
        V2WitnessChecks.text(frames.getJSONObject(7).getJSONObject("expected"), "target_ns"))
      destroyed = true; handle = 0
      check(jniCalls == 19 && witnesses == 8 && emissions == 8)
      check(library == DirectElf.inspect(targetContext, "libwalkthu_basalt_batch_v2.so", BuildConfig.SMOKE_V2_LIBRARY_SHA256))
      check(runtime == DirectElf.inspect(targetContext, "libc++_shared.so", BuildConfig.SMOKE_RUNTIME_SHA256))
      result.putString("walkthu_v2_status", "passed-public8-android-direct-jni-only")
      result.putString("artifact_sha256", library.hash); result.putString("case_sha256", BuildConfig.SMOKE_CASE_SHA256)
      result.putString("source_receipt_sha256", BuildConfig.SMOKE_V2_RECEIPT_SHA256)
      result.putString("facade_sha256", BuildConfig.SMOKE_V2_FACADE_SHA256)
      result.putInt("jni_calls", jniCalls); result.putInt("emissions", emissions); result.putInt("witnesses", witnesses)
      result.putString("private_journal_sha256", NativeWire.sha(journal.readBytes()))
      result.putBoolean("destroyed", true); result.putBoolean("Service_qualified", false)
      result.putBoolean("native_qualified", false); result.putBoolean("hardware_qualified", false)
      finish(Activity.RESULT_OK, result)
    } catch (error: Throwable) {
      // Do not reenter after a native failure. Actual process teardown belongs
      // to the bounded outer owner; missing close remains explicit unknown.
      result.putString("walkthu_v2_status", "failed-public8-android-direct-jni-only")
      result.putString("failure_stage", stage); result.putString("failure_class", error.javaClass.simpleName)
      result.putInt("jni_calls", jniCalls); result.putInt("emissions", emissions); result.putInt("witnesses", witnesses)
      result.putBoolean("destroyed", destroyed); result.putBoolean("live_handle_at_failure", handle > 0)
      finish(Activity.RESULT_CANCELED, result)
    }
  }
}
