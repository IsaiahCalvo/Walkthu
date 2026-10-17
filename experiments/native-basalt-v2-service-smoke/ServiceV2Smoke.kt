// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import org.json.JSONObject
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

/** Level2: unchanged production Client/Service/Binder, not an RN or hardware test. */
class ServiceV2Smoke : Instrumentation() {
  override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
  override fun onStart() {
    val result = Bundle()
    val journal = File(targetContext.filesDir, "native-v2-service-private.jsonl")
    var client: NativeBasaltClientV2? = null
    var stage = "fresh-journal"
    var calls = 0
    var emissions = 0
    var witnesses = 0
    val withdrawals = AtomicInteger(0)
    var epoch: String? = null
    var maxCallMs = 0L
    fun record(kind: String, value: JSONObject) {
      val line = JSONObject().put("kind", kind).put("value", value).toString() + "\n"
      check(journal.length() + line.toByteArray(Charsets.UTF_8).size <= 32L * 1024 * 1024)
      journal.appendText(line)
    }
    try {
      check(!journal.exists())
      val proof = targetContext.assets.open("level1-proof.json").use { it.readBytes() }
      check(NativeWire.sha(proof) == BuildConfig.NATIVE_BASALT_V2_RUNTIME_PROOF_SHA256)
      // This is the unchanged production gate. Inspect never loads JNI here.
      val library = ExtractedElfV2.inspect(targetContext)
      check(library.sha256 == BuildConfig.NATIVE_BASALT_V2_X86_64_SHA256 && library.abi == "x86_64")
      check(library.runtimeProof == NativeWire.sha(proof))
      val test = NativeWire.json(targetContext.assets.open("smoke-case.json").use { it.readBytes() }, 2 * 1024 * 1024)
      check(V2WitnessChecks.text(test, "schema") == "walkthu-android-public8-smoke/v1")
      check(V2WitnessChecks.text(test, "case_sha256") == BuildConfig.SMOKE_CASE_SHA256)
      val frames = test.getJSONArray("frames"); check(frames.length() == 8)
      check(V2WitnessChecks.authoredControls() == 15 && ContinuityChecks.authoredControls() == 23)
      val owner = NativeBasaltClientV2(targetContext) { _, token, _ ->
        check(client?.owner == token); withdrawals.incrementAndGet()
      }
      client = owner
      fun call(operation: String, payload: JSONObject): Pair<JSONObject, Map<String, Any?>> {
        stage = operation
        val encoded = payload.toString()
        val at = SystemClock.elapsedRealtime()
        val response = owner.call(operation, encoded)
        maxCallMs = maxOf(maxCallMs, SystemClock.elapsedRealtime() - at)
        calls++
        check(response["receiptAcknowledged"] == true && response["nativeFailed"] == false)
        check(response["protocol"] == NativeWireV2.PROTOCOL && response["owner"] == owner.owner)
        check(response["requestId"] == calls.toString())
        val currentEpoch = response["processEpoch"] as? String ?: error("missing-process-epoch")
        if (epoch == null) epoch = currentEpoch else check(epoch == currentEpoch)
        check(response["requestSha256"] == NativeWire.sha(encoded.toByteArray(Charsets.UTF_8)))
        check(response["nativeQualified"] == false && response["hardwareQualified"] == false)
        val raw = response["nativeReplyUtf8"] as? String ?: error("missing-original-native-reply")
        check(NativeWire.sha(raw.toByteArray(Charsets.UTF_8)) == response["nativeReplySha256"])
        if (operation != "close") {
          val provenance = response["sourceProvenanceUtf8"] as? String ?: error("missing-original-source-provenance")
          check(ContinuityChecks.same(JSONObject(provenance), payload.getJSONObject("sourceProvenance")))
        }
        record("production-client-original-reply", JSONObject().put("operation", operation)
          .put("transport", JSONObject(response)).put("request_utf8", encoded)
          .put("guest_monotonic_before_ms", at).put("guest_monotonic_after_ms", SystemClock.elapsedRealtime()))
        return NativeWire.json(raw.toByteArray(Charsets.UTF_8), NativeWireV2.MAX_REPLY) to response
      }
      stage = "production-connect-and-create"
      // One initialization budget spans bind, HELLO and create, including post-get delay.
      owner.connect(OperationDeadline(NativeWireV2.INIT_MS, SystemClock::elapsedRealtime))
      val created = call("create", test.getJSONObject("create")).first
      check(V2WitnessChecks.text(created, "status") == "created")
      check(V2WitnessChecks.text(created, "native_runtime_contract") == NativeV2Contract.RUNTIME)
      check(created.get("fresh_private_service_process_required") == true)
      val context = created.getJSONObject("native_context")
      val pid = V2WitnessChecks.integer(context.get("process_id"), 1).toInt()
      check(pid != Process.myPid())
      val startTicks = ProcessEvidence.read(pid) ?: error("missing-current-private-process-witness")
      check(V2WitnessChecks.text(context, "artifact_sha256") == library.sha256)
      check(V2WitnessChecks.text(context, "trust_boundary") == "owned-native-process-verified-model-copies")
      check(context.get("native_qualified") == false && context.isNull("physical_accuracy"))
      for (key in listOf("sensor_to_host_mapping", "camera_imu_mapping_qualification", "private_service_process_attestation", "processing_qualification")) check(context.isNull(key))
      val declaration = test.getJSONObject("create").getJSONObject("declaration")
      for (key in listOf("source_clock", "clock_epoch", "frame_epoch", "source_vector_frame", "image_processing_identity",
          "processing_implementation_sha256", "profile_restart_key", "calibration_sha256", "config_sha256")) {
        check(V2WitnessChecks.text(context, key) == V2WitnessChecks.text(declaration, key))
      }
      val registration = ContinuityChecks.fresh(created, context, declaration)
      record("created-service-owner-observation", JSONObject().put("process_id", pid).put("start_ticks", startTicks)
        .put("client_owner", owner.owner).put("process_epoch", epoch).put("android_api", android.os.Build.VERSION.SDK_INT)
        .put("library_identity", JSONObject(library.publicFields())))
      var priorEmission = -1L
      for (index in 0 until 8) {
        check(ProcessEvidence.read(pid) == startTicks)
        val frame = frames.getJSONObject(index); val submit = frame.getJSONObject("submit")
        val width = NativeWireV2.integer(submit, "width", 64, 320)
        val height = NativeWireV2.integer(submit, "height", 64, 240)
        val stride = NativeWireV2.integer(submit, "rowStride", width, 16384)
        val gray = NativeWireV2.base64(V2WitnessChecks.text(submit, "grayBase64"), 307200)
        check((height - 1L) * stride + width <= gray.size && submit.get("sourceValid") == true)
        check(NativeWireV2.ns(V2WitnessChecks.text(submit, "ordinal")) == index.toLong())
        val packed = ByteArray(width * height)
        for (row in 0 until height) System.arraycopy(gray, row * stride, packed, row * width, width)
        // All expectation fields and packed bytes are independent BEFORE IPC/native submit.
        val target = V2WitnessChecks.text(submit, "sourceNs")
        val capture = V2WitnessChecks.text(submit, "captureId")
        val expected = V2WitnessChecks.Expected(context.toString(), registration.toString(), target, capture,
          index, width, height, stride, NativeWireV2.sha(packed))
        record("independent-before-service-submit", JSONObject().put("ordinal", index).put("source_ns", target)
          .put("capture_id", capture).put("packed_gray_sha256", expected.packedGraySha256)
          .put("source_provenance", submit.getJSONObject("sourceProvenance")))
        val submitted = call("submit", submit).first
        check(V2WitnessChecks.text(submitted.getJSONObject("backend_reply"), "status") == "waiting-imu")
        val witness = V2WitnessChecks.read(submitted, expected); witnesses++
        val pump = frame.getJSONObject("pump")
        val pumped = call("pump", pump).first
        V2WitnessChecks.pump(pumped, expected, witness)
        val emitted = pumped.getJSONObject("backend_reply")
        check(V2WitnessChecks.text(emitted, "status") == "emitted")
        val d = emitted.getJSONObject("diagnostic_output"); val e = frame.getJSONObject("expected")
        for (key in listOf("target_ns", "capture_id", "consumed_imu_ns")) check(V2WitnessChecks.text(d, key) == V2WitnessChecks.text(e, key))
        check(V2WitnessChecks.text(d, "target_ns") == target && V2WitnessChecks.text(d, "capture_id") == capture)
        val grid = NativeWireV2.grid(pump); val consumed = NativeWireV2.ns(V2WitnessChecks.text(d, "consumed_imu_ns"))
        val source = NativeWireV2.ns(target)
        check(grid.times.isNotEmpty() && consumed == grid.times.last() && consumed > source && consumed <= source + 10000000L)
        check(ContinuityChecks.same(d.getJSONObject("native_context"), context))
        check(d.get("finite") == true && V2WitnessChecks.integer(d.get("revision")) == 0L)
        val emission = NativeWireV2.ns(V2WitnessChecks.text(d, "emission_steady_ns"))
        check(emission > priorEmission && emission <= NativeWireV2.ns(V2WitnessChecks.text(d, "receipt_steady_ns"))); priorEmission = emission
        check(d.get("native_qualified_position") == false && d.isNull("sensor_to_host_mapping") && d.isNull("physical_up_qualification"))
        ContinuityChecks.emission(d, registration, e, index); emissions++
      }
      val (closed, transport) = call("close", JSONObject())
      check(V2WitnessChecks.text(closed, "status") == "destroyed")
      ContinuityChecks.retirement(closed.getJSONObject("continuity_retirement"), registration,
        V2WitnessChecks.text(frames.getJSONObject(7).getJSONObject("expected"), "target_ns"))
      check(transport["binderDeathObserved"] == true && transport["processExitObserved"] == true && transport["disposed"] == true)
      check(ProcessEvidence.oldProcessAbsent(pid, startTicks) == true && owner.canReplaceAfterExit())
      check(calls == 18 && emissions == 8 && witnesses == 8 && withdrawals.get() == 1)
      var lateRefused = false
      try { owner.call("pump", frames.getJSONObject(7).getJSONObject("pump").toString()) } catch (_: Exception) { lateRefused = true }
      check(lateRefused && calls == 18 && withdrawals.get() == 1)
      check(library == ExtractedElfV2.inspect(targetContext))
      record("closed-service-owner-observation", JSONObject().put("process_id", pid).put("start_ticks", startTicks)
        .put("binder_death_observed", transport["binderDeathObserved"]).put("old_process_absent", transport["processExitObserved"])
        .put("late_retired_call_rejected", lateRefused).put("owner_withdrawals", withdrawals.get())
        .put("installed_native_file_rechecked", true).put("library_identity", JSONObject(ExtractedElfV2.inspect(targetContext).publicFields())))
      result.putString("walkthu_v2_service_status", "passed-public8-android-production-v2-service-only")
      result.putInt("calls", calls); result.putInt("emissions", emissions); result.putInt("witnesses", witnesses)
      result.putInt("private_service_pid", pid); result.putString("private_service_start_ticks", startTicks); result.putLong("max_call_ms", maxCallMs)
      result.putString("artifact_sha256", library.sha256); result.putString("case_sha256", BuildConfig.SMOKE_CASE_SHA256)
      result.putString("level1_proof_sha256", library.runtimeProof)
      result.putString("private_journal_sha256", NativeWireV2.sha(journal.readBytes()))
      result.putBoolean("native_closed", true); result.putBoolean("binder_death_observed", true)
      result.putBoolean("old_process_absent", true); result.putBoolean("RN_module_exercised", false)
      result.putBoolean("native_qualified", false); result.putBoolean("hardware_qualified", false)
      finish(Activity.RESULT_OK, result)
    } catch (error: Throwable) {
      client?.poison("service-v2-smoke-failed")
      result.putString("walkthu_v2_service_status", "failed-public8-android-production-v2-service-only")
      result.putString("failure_stage", stage); result.putString("failure_class", error.javaClass.simpleName)
      result.putInt("calls", calls); result.putInt("emissions", emissions); result.putInt("witnesses", witnesses)
      finish(Activity.RESULT_CANCELED, result)
    }
  }
}
