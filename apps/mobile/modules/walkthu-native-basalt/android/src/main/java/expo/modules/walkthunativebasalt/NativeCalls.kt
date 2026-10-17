// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.content.Context
import android.system.Os
import org.json.JSONObject
import org.walkthu.nativebasalt.NativeBatch
import java.io.File
import java.nio.ByteBuffer

/** Constructed and used exclusively by the Service's single serial JNI actor. */
internal class NativeReplyFailure(val raw: ByteArray) : Exception("native-response-requires-retirement")

internal class NativeCalls(private val context: Context) {
  var sourceProvenanceUtf8: String? = null; private set
  private var handle = 0L
  private var scope: NativeWire.Scope? = null
  private var loaded: ExtractedElf.Identity? = null
  private var declaration: JSONObject? = null
  private val frameKeys = setOf("sourceNs","ordinal","width","height","rowStride","grayBase64","captureId","sourceValid",
    "sourceClock","clockEpoch","frameEpoch","pairedGridSourceNs","accelGyro","sourceProvenance")
  fun execute(operation: String, bytes: ByteArray): ByteArray {
    val j = NativeWire.json(bytes,NativeWire.MAX_REQUEST)
    sourceProvenanceUtf8 = if(operation == "close") null else NativeWire.metadata(j)
    val raw = when(operation) {
      "create" -> {
        check(handle == 0L && loaded == null)
        NativeWire.keys(j,setOf("calibrationBase64","configBase64","declaration","sourceProvenance"))
        val calibration = NativeWire.base64(NativeWire.string(j,"calibrationBase64"),65536)
        val config = NativeWire.base64(NativeWire.string(j,"configBase64"),65536)
        val d = j.getJSONObject("declaration")
        NativeWire.keys(d,setOf("schema","source_clock","clock_epoch","frame_epoch","image_processing_identity",
          "processing_implementation_sha256","profile_restart_key","calibration_sha256","config_sha256","source_vector_frame","accel_unit","gyro_unit"))
        d.keys().forEach { NativeWire.label(NativeWire.string(d,it)) }
        require(d.getString("schema") == "walkthu-native-jni-model-declaration/v1" && d.getString("accel_unit") == "m/s2" && d.getString("gyro_unit") == "rad/s")
        require(d.getString("calibration_sha256") == NativeWire.sha(calibration) && d.getString("config_sha256") == NativeWire.sha(config)) { "model-byte-hash-mismatch" }
        require(Regex("[0-9a-f]{64}").matches(d.getString("processing_implementation_sha256")))
        NativeWire.metadata(j)
        val declaration = d.toString().toByteArray(Charsets.UTF_8).also { require(it.size <= 8192) }
        this.declaration = d
        scope = NativeWire.Scope(d.getString("source_clock"),d.getString("clock_epoch"),d.getString("frame_epoch"))
        loaded = ExtractedElf.load(context)
        val parent = File(context.noBackupFilesDir,"walkthu-native-basalt-models")
        require(parent.isDirectory || parent.mkdir()); Os.chmod(parent.path,448)
        require(parent.canonicalPath == parent.absolutePath)
        handle = NativeBatch.create(parent.path,calibration,config,declaration)
        require(handle > 0)
        NativeBatch.creation(handle)
      }
      "submit" -> {
        check(handle > 0); NativeWire.keys(j,frameKeys); scope!!.check(j)
        require(j.get("sourceValid") == true) { "source-invalid-no-native-reentry" }
        val w = NativeWire.integer(j,"width",64,320); val h = NativeWire.integer(j,"height",64,240)
        val stride = NativeWire.integer(j,"rowStride",w,16384)
        val gray = NativeWire.base64(NativeWire.string(j,"grayBase64"),307200)
        require((h-1L)*stride+w <= gray.size)
        val direct = ByteBuffer.allocateDirect(gray.size); direct.put(gray); direct.flip()
        val g = NativeWire.grid(j); NativeWire.metadata(j)
        NativeBatch.submit(handle,NativeWire.ns(NativeWire.string(j,"sourceNs")),NativeWire.ns(NativeWire.string(j,"ordinal")),w,h,stride,
          direct,NativeWire.label(NativeWire.string(j,"captureId")),true,scope!!.source,scope!!.clock,scope!!.frame,g.times,g.values)
      }
      "pump" -> {
        check(handle > 0); NativeWire.keys(j,setOf("sourceClock","clockEpoch","frameEpoch","pairedGridSourceNs","accelGyro","sourceProvenance")); scope!!.check(j)
        val g = NativeWire.grid(j); NativeWire.metadata(j)
        NativeBatch.pump(handle,scope!!.source,scope!!.clock,scope!!.frame,g.times,g.values)
      }
      "close" -> { check(handle > 0); NativeWire.keys(j,emptySet()); NativeBatch.close(handle) }
      else -> error("unknown-native-operation")
    }
    val response = NativeWire.json(raw,NativeWire.MAX_REPLY)
    val status = NativeWire.string(response,"status")
    val allowed = when(operation) {
      "create" -> setOf("created"); "close" -> setOf("destroyed")
      else -> setOf("emitted","waiting-imu","waiting-camera","backpressure")
    }
    if(status !in allowed) throw NativeReplyFailure(raw)
    if(operation == "create") {
      require(status == "created")
      val c = response.getJSONObject("native_context"); val d = declaration!!
      require(c.getString("schema") == "walkthu-owned-native-model-context/v1" && c.getString("artifact_sha256") == loaded!!.sha256)
      for(key in listOf("calibration_sha256","config_sha256","source_clock","clock_epoch","frame_epoch","image_processing_identity",
        "processing_implementation_sha256","profile_restart_key","source_vector_frame")) require(c.getString(key) == d.getString(key)) { "native-created-context-mismatch" }
      require(c.getLong("process_id") == android.os.Process.myPid().toLong()) { "native-process-context-mismatch" }
    }
    if(operation == "close") require(status == "destroyed") { "native-destroy-not-observed" }
    // The original JSON, including exact consumption/clock/model fields, is returned unchanged.
    // No ACK or submitted timestamp is substituted for a backend consumed watermark.
    return raw
  }
}
