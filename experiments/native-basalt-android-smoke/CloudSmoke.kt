// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import org.json.JSONObject
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

/** Framework instrumentation exercises the unchanged production client and Service.
 * Detailed replies stay in the debuggable app's private directory, never logcat. */
class CloudSmoke : Instrumentation() {
  override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
  override fun onStart() {
    val result = Bundle()
    val journal = File(targetContext.filesDir, "native-smoke-private.jsonl")
    var client: NativeBasaltClient? = null
    var calls = 0
    var emissions = 0
    val withdrawals = AtomicInteger(0)
    var stage = "read-public-case"
    var maxCallMs = 0L
    try {
      check(!journal.exists()) { "fresh-install-or-cleared-owned-result-required" }
      val source = targetContext.assets.open("smoke-case.json").use { it.readBytes() }
      val test = NativeWire.json(source, 2 * 1024 * 1024)
      check(test.getString("schema") == "walkthu-android-public8-smoke/v1")
      val frames = test.getJSONArray("frames")
      check(frames.length() == 8)
      stage = "authored-continuity-reader-controls"
      val authoredRejects = ContinuityChecks.authoredControls()
      check(authoredRejects == 23)
      journal.appendText(JSONObject().put("scope", "authored-reader-controls-not-IPC-or-native-proof")
        .put("mutations_rejected", authoredRejects).toString() + "\n")
      val owner = NativeBasaltClient(targetContext) { _, _, _ -> withdrawals.incrementAndGet() }
      client = owner
      stage = "connect-production-client"
      owner.connect(OperationDeadline(NativeWire.INIT_MS, android.os.SystemClock::elapsedRealtime))
      fun call(operation: String, payload: JSONObject): Pair<JSONObject, Map<String, Any?>> {
        stage = operation
        val started = android.os.SystemClock.elapsedRealtime()
        val response = owner.call(operation, payload.toString())
        maxCallMs = maxOf(maxCallMs, android.os.SystemClock.elapsedRealtime() - started)
        calls++
        check(response["receiptAcknowledged"] == true && response["nativeFailed"] == false)
        check(response["protocol"] == NativeWire.PROTOCOL && response["owner"] == owner.owner)
        val raw = response["nativeReplyUtf8"] as? String ?: error("missing-native-body")
        check(NativeWire.sha(raw.toByteArray(Charsets.UTF_8)) == response["nativeReplySha256"])
        journal.appendText(JSONObject().put("operation", operation).put("transport", JSONObject(response)).toString() + "\n")
        return NativeWire.json(raw.toByteArray(Charsets.UTF_8), NativeWire.MAX_REPLY) to response
      }
      val creation = call("create", test.getJSONObject("create")).first
      check(creation.getString("status") == "created")
      check(creation.getString("native_runtime_contract") == "walkthu-native-jni-batch/v1")
      val context = creation.getJSONObject("native_context")
      check(context.getString("artifact_sha256") == BuildConfig.NATIVE_BASALT_X86_64_SHA256)
      check(context.getLong("process_id") != android.os.Process.myPid().toLong())
      check(!context.getBoolean("native_qualified") && context.isNull("physical_accuracy"))
      val declaration = test.getJSONObject("create").getJSONObject("declaration")
      val registration = ContinuityChecks.fresh(creation, context, declaration)
      val scopeKeys = listOf("source_clock", "clock_epoch", "frame_epoch")
      val modelKeys = scopeKeys + listOf("source_vector_frame", "image_processing_identity", "processing_implementation_sha256",
        "profile_restart_key", "calibration_sha256", "config_sha256")
      for (key in modelKeys) check(context.getString(key) == declaration.getString(key))
      var priorHost = -1L
      for (index in 0 until frames.length()) {
        val frame = frames.getJSONObject(index)
        val waiting = call("submit", frame.getJSONObject("submit")).first
        check(waiting.getString("status") == "waiting-imu")
        val emitted = call("pump", frame.getJSONObject("pump")).first
        check(emitted.getString("status") == "emitted")
        val diagnostic = emitted.getJSONObject("diagnostic_output")
        val expected = frame.getJSONObject("expected")
        for (key in listOf("target_ns", "capture_id", "consumed_imu_ns")) check(diagnostic.getString(key) == expected.getString(key))
        check(diagnostic.getBoolean("finite") && diagnostic.getInt("revision") == 0)
        check(ContinuityChecks.same(diagnostic.getJSONObject("native_context"), context))
        for (key in scopeKeys) check(diagnostic.getString(key) == declaration.getString(key))
        val host = NativeWire.ns(diagnostic.getString("emission_steady_ns"))
        check(host > priorHost && host <= NativeWire.ns(diagnostic.getString("receipt_steady_ns")))
        priorHost = host
        check(!diagnostic.getBoolean("native_qualified_position"))
        check(diagnostic.isNull("sensor_to_host_mapping") && diagnostic.isNull("physical_up_qualification"))
        ContinuityChecks.emission(diagnostic, registration, expected, index)
        emissions++
      }
      val (closed, transport) = call("close", JSONObject())
      // Independent observation only. EPERM is unknown; Binder death is not PID absence.
      val directAbsence: Boolean? = try {
        Os.kill(context.getInt("process_id"), 0); false
      } catch (error: ErrnoException) {
        if (error.errno == OsConstants.ESRCH) true else null
      }
      journal.appendText(JSONObject().put("observation", "post-close-kill-zero")
        .put("process_absent", directAbsence ?: JSONObject.NULL).toString() + "\n")
      check(closed.getString("status") == "destroyed")
      val retirement = closed.getJSONObject("continuity_retirement")
      ContinuityChecks.retirement(retirement, registration, frames.getJSONObject(7).getJSONObject("expected").getString("target_ns"))
      check(transport["binderDeathObserved"] == true && transport["processExitObserved"] == true && transport["disposed"] == true)
      check(owner.canReplaceAfterExit())
      check(calls == 18 && emissions == 8 && withdrawals.get() == 1)
      result.putString("walkthu_status", "passed-public8-android-service-native-only")
      result.putInt("calls", calls); result.putInt("emissions", emissions)
      result.putLong("max_call_ms", maxCallMs)
      result.putString("independent_kill_zero_absence", directAbsence?.toString() ?: "unknown")
      result.putString("artifact_sha256", BuildConfig.NATIVE_BASALT_X86_64_SHA256)
      result.putString("case_sha256", test.getString("case_sha256"))
      result.putString("private_journal_sha256", NativeWire.sha(journal.readBytes()))
      result.putBoolean("native_qualified", false); result.putBoolean("hardware_qualified", false)
      finish(Activity.RESULT_OK, result)
    } catch (error: Throwable) {
      client?.poison("cloud-smoke-failed")
      // No throwable message/stack can accidentally publish native values or file contents.
      result.putString("walkthu_status", "failed-public8-android-service-native-only")
      result.putString("failure_class", error.javaClass.simpleName)
      result.putString("failure_stage", stage)
      result.putInt("calls", calls); result.putInt("emissions", emissions)
      finish(Activity.RESULT_CANCELED, result)
    }
  }
}
