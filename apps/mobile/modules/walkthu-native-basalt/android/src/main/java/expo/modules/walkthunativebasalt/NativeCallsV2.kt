// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.content.Context
import android.system.Os
import org.json.JSONObject
import org.walkthu.nativebasalt.NativeBatchV2
import java.io.File
import java.nio.ByteBuffer

/** Constructed and used exclusively by the Service's single serial JNI actor. */
internal class NativeReplyFailureV2(val raw: ByteArray) : Exception("native-response-requires-retirement")

internal class NativeCallsV2(private val context: Context) {
  var sourceProvenanceUtf8: String? = null; private set
  private var handle = 0L
  private var scope: NativeWireV2.Scope? = null
  private var loaded: ExtractedElfV2.Identity? = null
  private var declaration: JSONObject? = null
  private val frameKeys = setOf("sourceNs","ordinal","width","height","rowStride","grayBase64","captureId","sourceValid",
    "sourceClock","clockEpoch","frameEpoch","pairedGridSourceNs","accelGyro","sourceProvenance")
  fun execute(operation: String, bytes: ByteArray): ByteArray {
    val j = NativeWireV2.json(bytes,NativeWireV2.MAX_REQUEST)
    sourceProvenanceUtf8 = if(operation == "close") null else NativeWireV2.metadata(j)
    val raw = when(operation) {
      "create" -> {
        check(handle == 0L && loaded == null)
        NativeWireV2.keys(j,setOf("calibrationBase64","configBase64","declaration","sourceProvenance"))
        val calibration = NativeWireV2.base64(NativeWireV2.string(j,"calibrationBase64"),65536)
        val config = NativeWireV2.base64(NativeWireV2.string(j,"configBase64"),65536)
        val d = j.getJSONObject("declaration")
        NativeWireV2.keys(d,setOf("schema","source_clock","clock_epoch","frame_epoch","image_processing_identity",
          "processing_implementation_sha256","profile_restart_key","calibration_sha256","config_sha256","source_vector_frame","accel_unit","gyro_unit"))
        d.keys().forEach { NativeWireV2.label(NativeWireV2.string(d,it)) }
        require(d.getString("schema") == "walkthu-native-jni-model-declaration/v1" && d.getString("accel_unit") == "m/s2" && d.getString("gyro_unit") == "rad/s")
        require(d.getString("calibration_sha256") == NativeWireV2.sha(calibration) && d.getString("config_sha256") == NativeWireV2.sha(config)) { "model-byte-hash-mismatch" }
        require(Regex("[0-9a-f]{64}").matches(d.getString("processing_implementation_sha256")))
        NativeWireV2.metadata(j)
        val declaration = d.toString().toByteArray(Charsets.UTF_8).also { require(it.size <= 8192) }
        this.declaration = d
        scope = NativeWireV2.Scope(d.getString("source_clock"),d.getString("clock_epoch"),d.getString("frame_epoch"))
        loaded = ExtractedElfV2.load(context)
        val parent = File(context.noBackupFilesDir,"walkthu-native-basalt-models-v2")
        require(parent.isDirectory || parent.mkdir()); Os.chmod(parent.path,448)
        require(parent.canonicalPath == parent.absolutePath)
        handle = NativeBatchV2.create(parent.path,calibration,config,declaration)
        require(handle > 0)
        NativeBatchV2.creation(handle)
      }
      "submit" -> {
        check(handle > 0); NativeWireV2.keys(j,frameKeys); scope!!.check(j)
        require(j.get("sourceValid") == true) { "source-invalid-no-native-reentry" }
        val w = NativeWireV2.integer(j,"width",64,320); val h = NativeWireV2.integer(j,"height",64,240)
        val stride = NativeWireV2.integer(j,"rowStride",w,16384)
        val gray = NativeWireV2.base64(NativeWireV2.string(j,"grayBase64"),307200)
        require((h-1L)*stride+w <= gray.size)
        val direct = ByteBuffer.allocateDirect(gray.size); direct.put(gray); direct.flip()
        val g = NativeWireV2.grid(j); NativeWireV2.metadata(j)
        NativeBatchV2.submit(handle,NativeWireV2.ns(NativeWireV2.string(j,"sourceNs")),NativeWireV2.ns(NativeWireV2.string(j,"ordinal")),w,h,stride,
          direct,NativeWireV2.label(NativeWireV2.string(j,"captureId")),true,scope!!.source,scope!!.clock,scope!!.frame,g.times,g.values)
      }
      "pump" -> {
        check(handle > 0); NativeWireV2.keys(j,setOf("sourceClock","clockEpoch","frameEpoch","pairedGridSourceNs","accelGyro","sourceProvenance")); scope!!.check(j)
        val g = NativeWireV2.grid(j); NativeWireV2.metadata(j)
        NativeBatchV2.pump(handle,scope!!.source,scope!!.clock,scope!!.frame,g.times,g.values)
      }
      "close" -> { check(handle > 0); NativeWireV2.keys(j,emptySet()); NativeBatchV2.close(handle) }
      else -> error("unknown-native-operation")
    }
    val outer = NativeWireV2.json(raw,NativeWireV2.MAX_REPLY)
    val enveloped = operation == "submit" || operation == "pump"
    // Native failures may be unwrapped. Preserve those original bytes for the
    // failed completion, then retire the process without another native call.
    if(enveloped && outer.optString("protocol") != NativeV2Contract.RUNTIME) throw NativeReplyFailureV2(raw)
    val response = if(enveloped) {
      NativeWireV2.keys(outer,setOf("protocol","backend_reply","frontend_witness"))
      require(outer.isNull("frontend_witness") || outer.get("frontend_witness") is JSONObject)
      outer.getJSONObject("backend_reply")
    } else outer
    val status = NativeWireV2.string(response,"status")
    if(!NativeV2Contract.acceptedStatus(operation,enveloped,status)) throw NativeReplyFailureV2(raw)
    if(operation == "create") {
      require(status == "created")
      require(response.getString("native_runtime_contract") == NativeV2Contract.RUNTIME)
      require(response.getBoolean("fresh_private_service_process_required"))
      val c = response.getJSONObject("native_context"); val d = declaration!!
      require(c.getString("schema") == "walkthu-owned-native-model-context/v1" && c.getString("artifact_sha256") == loaded!!.sha256)
      for(key in listOf("calibration_sha256","config_sha256","source_clock","clock_epoch","frame_epoch","image_processing_identity",
        "processing_implementation_sha256","profile_restart_key","source_vector_frame")) require(c.getString(key) == d.getString(key)) { "native-created-context-mismatch" }
      require(c.getLong("process_id") == android.os.Process.myPid().toLong()) { "native-process-context-mismatch" }
    }
    if(operation == "close") require(status == "destroyed") { "native-destroy-not-observed" }
    // The original v2 envelope and body_utf8/hash, including exact consumption,
    // clocks and prebackend witness, are returned unchanged. No feature key is
    // inferred from backend diagnostics here.
    // No ACK or submitted timestamp is substituted for a backend consumed watermark.
    return raw
  }
}
