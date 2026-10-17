// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.util.Base64
import android.util.JsonReader
import android.util.JsonToken
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.StringReader
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest

internal object NativeWireV2 {
  const val PROTOCOL = "walkthu-native-basalt-service/v2"
  const val HELLO = 1; const val CALL = 2; const val RETIRE = 3
  const val READY = 11; const val ACK = 12; const val BODY = 13; const val FAILED = 14; const val DONE = 15
  const val MAX_REQUEST = 524288; const val MAX_REPLY = 1048576
  const val INIT_MS = 5000L; const val RPC_MS = 900L; const val EXIT_MS = 1000L
  fun label(value: String): String { require(value.length in 1..256 && value.all { it.code in 32..126 }); return value }
  fun ns(value: String): Long { require(Regex("0|[1-9][0-9]{0,18}").matches(value)); return value.toLong().also { require(it >= 0) } }
  fun sha(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
  fun read(fd: ParcelFileDescriptor, cap: Int): ByteArray = ParcelFileDescriptor.AutoCloseInputStream(fd).use { input ->
    val result = ByteArrayOutputStream(); val block = ByteArray(8192)
    while (true) { val n = input.read(block); if (n < 0) break; require(result.size() + n <= cap) { "wire-cap" }; result.write(block, 0, n) }
    result.toByteArray().also { require(it.isNotEmpty()) }
  }
  fun text(bytes: ByteArray): String = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
  /** JSONReader prepass rejects duplicate keys, nonfinite values and unbounded nesting. */
  fun json(bytes: ByteArray, cap: Int): JSONObject {
    require(bytes.size in 1..cap)
    val source = text(bytes); var nodes = 0
    JsonReader(StringReader(source)).use { reader ->
      reader.isLenient = false
      fun value(depth: Int) {
        require(depth <= 12 && ++nodes <= 50000) { "json-depth-or-nodes" }
        when (reader.peek()) {
          JsonToken.BEGIN_OBJECT -> { reader.beginObject(); val names = HashSet<String>(); while (reader.hasNext()) { require(names.add(reader.nextName())) { "duplicate-key" }; value(depth+1) }; reader.endObject() }
          JsonToken.BEGIN_ARRAY -> { reader.beginArray(); while (reader.hasNext()) value(depth+1); reader.endArray() }
          JsonToken.STRING -> reader.nextString()
          JsonToken.NUMBER -> require(reader.nextString().toDouble().isFinite())
          JsonToken.BOOLEAN -> reader.nextBoolean()
          JsonToken.NULL -> reader.nextNull()
          else -> error("json-token")
        }
      }
      value(0); require(reader.peek() == JsonToken.END_DOCUMENT)
    }
    return JSONObject(source)
  }
  fun keys(value: JSONObject, expected: Set<String>) { require(value.keys().asSequence().toSet() == expected) { "wire-fields" } }
  fun base64(value: String, cap: Int): ByteArray {
    require(value.length <= ((cap+2)/3)*4)
    val decoded = Base64.decode(value, Base64.NO_WRAP)
    require(decoded.size in 1..cap && Base64.encodeToString(decoded, Base64.NO_WRAP) == value) { "base64-canonical-cap" }
    return decoded
  }
  fun string(j: JSONObject, key: String): String = (j.get(key) as? String) ?: error("string-$key")
  fun integer(j: JSONObject, key: String, min: Int, max: Int): Int {
    val n = j.get(key); require(n is Int || n is Long); return (n as Number).toLong().also { require(it in min.toLong()..max.toLong()) }.toInt()
  }
  data class Scope(val source: String, val clock: String, val frame: String) {
    fun check(j: JSONObject) { require(string(j,"sourceClock") == source && string(j,"clockEpoch") == clock && string(j,"frameEpoch") == frame) { "scope-change-requires-new-process" } }
  }
  data class Grid(val times: LongArray, val values: DoubleArray)
  fun grid(j: JSONObject): Grid {
    val times = j.getJSONArray("pairedGridSourceNs"); val vectors = j.getJSONArray("accelGyro")
    require(times.length() <= 128 && vectors.length() == times.length()*6) { "paired-grid-cap" }
    val t = LongArray(times.length()) { ns(times.get(it) as? String ?: error("exact-grid-ns")) }
    for (i in 1 until t.size) require(t[i] > t[i-1]) { "grid-order" }
    val v = DoubleArray(vectors.length()) { val raw = vectors.get(it); require(raw is Number); raw.toDouble().also { x -> require(x.isFinite()) } }
    return Grid(t,v)
  }
  fun metadata(j: JSONObject): String {
    val source = j.getJSONObject("sourceProvenance").toString()
    require(source.toByteArray(Charsets.UTF_8).size <= 16384) { "provenance-cap" }; return source
  }
  fun descriptor(bundle: Bundle): ParcelFileDescriptor = bundle.getParcelable("pipe") as? ParcelFileDescriptor ?: error("missing-pipe")
}
