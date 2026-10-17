package expo.modules.walkthuindoorcapture

import java.nio.ByteBuffer

/** Original platform-independent boundary helpers. No pose/calibration inference. */
internal class SourceClock {
  private var last: Long? = null
  var invalid = false
    private set
  fun admit(ns: Long): Boolean {
    if (invalid) return false
    val previous = last
    if (ns < 0 || (previous != null && ns < previous)) { invalid = true; return false }
    if (previous == ns) return false
    last = ns
    return true
  }
}

internal class Generation {
  private var value = 0L
  fun advance(): Long { check(value < Long.MAX_VALUE); value += 1; return value }
  fun owns(ticket: Long) = ticket == value
}

internal data class MailboxOffer(val accepted: Boolean, val schedule: Boolean)
/** Capacity is checked before any Handler.post. Exactly one owned drain may be scheduled. */
internal class Mailbox<T>(private val capacity: Int = 32) {
  init { require(capacity in 1..64) }
  private val values = java.util.ArrayDeque<T>()
  private var scheduled = false
  private var closed = false
  @Volatile var dropped = 0L
    private set
  @Synchronized fun offer(value: T): MailboxOffer {
    if (closed || values.size == capacity) { dropped = increment(dropped); return MailboxOffer(false, false) }
    values.addLast(value)
    val schedule = !scheduled
    scheduled = true
    return MailboxOffer(true, schedule)
  }
  @Synchronized fun take(): T? = values.pollFirst()
  @Synchronized fun finishDrain(): Boolean {
    if (closed || values.isEmpty()) { scheduled = false; return false }
    return true
  }
  @Synchronized fun close() { closed = true; values.clear(); scheduled = false }
  @Synchronized fun size() = values.size
}

internal data class ResultMetadata(val timestampNs: Long, val frameNumber: Long, val fields: Map<String, Any?>, val opticalKey: String? = null)

/** Late/unmatched metadata remains unknown. No borrowed image is retained for later matching. */
internal class TimestampJoin(private val capacity: Int = 32) {
  init { require(capacity in 1..64) }
  private val values = LinkedHashMap<Long, ResultMetadata>()
  var dropped = 0L
    private set
  var invalid = false
    private set
  @Synchronized fun offer(value: ResultMetadata): Boolean {
    if (invalid) return false
    if (value.timestampNs < 0 || value.frameNumber < 0) { invalid = true; return false }
    val old = values[value.timestampNs]
    if (old != null) {
      if (old != value) invalid = true
      return false
    }
    // Own a field map; callers construct only bounded scalar/list values.
    values[value.timestampNs] = value.copy(fields = value.fields.toMap())
    if (values.size > capacity) {
      values.remove(values.keys.first())
      dropped = increment(dropped)
    }
    return true
  }
  @Synchronized fun take(timestampNs: Long): ResultMetadata? = if (invalid) null else values.remove(timestampNs)
  @Synchronized fun size() = values.size
}

/** One outstanding message, no expiry/requeue and no unbounded JS event queue. */
internal class AckWindow(private val epoch: String) {
  private var sequence = 0L
  private var pending: String? = null
  var dropped = 0L
    private set
  @Synchronized fun claim(): String? {
    if (pending != null || sequence == Long.MAX_VALUE) { dropped = increment(dropped); return null }
    sequence += 1
    return "$epoch:callback-$sequence".also { pending = it }
  }
  /** A deferred flush retains its samples; it has not dropped a batch. */
  @Synchronized fun claimIfAvailable(): String? = if (pending != null) null else claim()
  @Synchronized fun acknowledge(token: String): Boolean {
    if (pending != token) return false
    pending = null
    return true
  }
  /** Cancellation of a message never published; this is not a consumer/backend ACK. */
  @Synchronized fun withdrawUnpublished(token: String): Boolean {
    if (pending != token) return false
    pending = null
    return true
  }
  @Synchronized fun owns(token: String) = pending == token
}

internal fun increment(value: Long) = if (value == Long.MAX_VALUE) value else value + 1
internal fun addCount(value: Long, count: Int): Long {
  require(value >= 0 && count >= 0)
  return if (Long.MAX_VALUE - value < count) Long.MAX_VALUE else value + count
}
internal data class ImageGeometry(
  val width: Int, val height: Int, val left: Int, val top: Int, val right: Int, val bottom: Int,
  val rowStride: Int, val pixelStride: Int, val rotationDegrees: Int
) {
  /** copyGray never applies this presentation hint to pixels. Preserve it as raw
   * metadata, but compare all actual source-buffer geometry fields independently.
   * Not applicable to a producer that rotates/mirrors pixels. */
  fun sameUnrotatedPixelGeometry(other: ImageGeometry): Boolean {
    validate(); other.validate()
    return copy(rotationDegrees = 0) == other.copy(rotationDegrees = 0)
  }
  fun validate() {
    require(width in 1..8192 && height in 1..8192)
    require(left >= 0 && top >= 0 && right <= width && bottom <= height && left < right && top < bottom)
    require(rowStride in 1..1048576 && pixelStride in 1..16)
    require(rotationDegrees == 0 || rotationDegrees == 90 || rotationDegrees == 180 || rotationDegrees == 270)
    require((width - 1L) * pixelStride < rowStride)
  }
}
internal enum class CaptureOutputProfile(val wireName: String, val maxWidth: Int, val maxHeight: Int) {
  DIAGNOSTIC("diagnostic-160x120", 160, 120),
  TRACKING("tracking-320x240", 320, 240);
  companion object {
    fun fromWire(value: String?): CaptureOutputProfile? =
      if (value == null) DIAGNOSTIC else values().firstOrNull { it.wireName == value }
  }
}

/** Props commit together: active may arrive before profile in the same RN batch. */
internal class CaptureOutputSettings {
  private var requestedProfile: String? = null
  private var requestedActive = false
  private var ready = false
  private var resetRequired = false
  var profile = CaptureOutputProfile.DIAGNOSTIC
    private set
  val active get() = ready && requestedActive && !resetRequired
  fun setActive(value: Boolean) { requestedActive = value; if (!value) resetRequired = false }
  fun setProfile(value: String?) { requestedProfile = value }
  fun commit(acquired: Boolean): String? {
    ready = true
    val next = CaptureOutputProfile.fromWire(requestedProfile)
    if (next == null) { resetRequired = true; return "output-profile-invalid" }
    val changed = next != profile
    profile = next
    if (acquired && requestedActive && changed) { resetRequired = true; return "output-profile-changed-reset-required" }
    return null
  }
}

internal data class GrayFrame(val width: Int, val height: Int, val bytes: ByteArray)

/** Unrotated cropped Y samples. Floor sampling and integer geometry are emitted verbatim. */
internal fun copyGray(source: ByteBuffer, geometry: ImageGeometry, profile: CaptureOutputProfile = CaptureOutputProfile.DIAGNOSTIC): GrayFrame {
  geometry.validate()
  val cropWidth = geometry.right - geometry.left
  val cropHeight = geometry.bottom - geometry.top
  val scale = minOf(1.0, profile.maxWidth.toDouble() / cropWidth, profile.maxHeight.toDouble() / cropHeight)
  val outputWidth = maxOf(1, (cropWidth * scale).toInt())
  val outputHeight = maxOf(1, (cropHeight * scale).toInt())
  val output = ByteArray(outputWidth * outputHeight)
  val buffer = source.asReadOnlyBuffer()
  val base = buffer.position().toLong()
  for (y in 0 until outputHeight) {
    val sourceY = geometry.top + ((2L * y + 1) * cropHeight / (2L * outputHeight)).toInt()
    for (x in 0 until outputWidth) {
      val sourceX = geometry.left + ((2L * x + 1) * cropWidth / (2L * outputWidth)).toInt()
      val index = base + sourceY.toLong() * geometry.rowStride + sourceX.toLong() * geometry.pixelStride
      require(index >= base && index < buffer.limit().toLong())
      output[y * outputWidth + x] = buffer.get(index.toInt())
    }
  }
  return GrayFrame(outputWidth, outputHeight, output)
}

/** Software observation order only. This counter is never a native capture/frame identity. */
internal class ObservationCounter(initial: Long = 0L) {
  private var value = initial
  init { require(initial in 0L..9007199254740991L) }
  @Synchronized fun next(): Long? {
    if (value == 9007199254740991L) return null
    value += 1
    return value
  }
}

/** Native read and JS bracketing are separate. No camera acquisition or rate/error bound. */
internal fun readNativeClock(sessionEpoch: String?, ownsSession: () -> Boolean, read: () -> Long): Map<String, Any?> {
  fun result(state: String, reason: String, value: Long? = null): Map<String, Any?> = mapOf(
    "status" to state, "reason" to reason, "sessionEpoch" to if (state == "available") sessionEpoch else null,
    "clockId" to "android-elapsed-realtime", "valueNs" to value?.toString(), "unit" to "ns", "semantics" to "native-read"
  )
  if (sessionEpoch == null || !ownsSession()) return result("unavailable", "native-session-unavailable")
  return try {
    val value = read()
    if (value < 0) result("failed", "native-clock-value-invalid")
    else if (!ownsSession()) result("unavailable", "native-session-changed")
    else result("available", "native-clock-read", value)
  } catch (_: Exception) { result("failed", "native-clock-read-failed") }
}

internal data class AdditionalInfoFrame(
  val type: Int, val serial: Int, val callbackOrdinal: Long, val receiptElapsedRealtimeNs: Long,
  val floatValues: List<Double>?, val intValues: List<Int>?
)

/** Copies complete bounded API metadata sets; missing/truncated sets have no reusable authority. */
internal class AdditionalInfoFrames(private val capacity: Int = 16) {
  init { require(capacity in 2..16) }
  private val pending = ArrayList<AdditionalInfoFrame>(capacity)
  private var complete: List<AdditionalInfoFrame>? = null
  private var collecting = false
  private var lastOrdinal = 0L
  var dropped = 0L
    private set
  private fun copy(frame: AdditionalInfoFrame) = frame.copy(floatValues = frame.floatValues?.toList(), intValues = frame.intValues?.toList())
  private fun abandon(count: Int = pending.size) {
    dropped = addCount(dropped, count)
    pending.clear(); complete = null; collecting = false
  }
  fun offer(frame: AdditionalInfoFrame): Boolean {
    // Only documented numeric calibration/placement/sampling/delay/temperature payloads.
    // Unknown/vendor custom payloads may contain identifiers and are not exported.
    if (frame.type !in listOf(0, 1, 65536, 65537, 65538, 65539, 65540) ||
      frame.callbackOrdinal <= lastOrdinal || frame.callbackOrdinal > 9007199254740991L || frame.receiptElapsedRealtimeNs < 0 ||
      (frame.floatValues?.let { it.size > 64 || it.any { value -> !value.isFinite() } } == true) || (frame.intValues?.size ?: 0) > 64) {
      abandon(pending.size + 1); return false
    }
    lastOrdinal = frame.callbackOrdinal
    if (frame.type == 0) { // Android SensorAdditionalInfo.TYPE_FRAME_BEGIN, source-pinned constant.
      abandon()
      collecting = true
    } else if (!collecting) { abandon(1); return false }
    if (pending.size == capacity) { abandon(pending.size + 1); return false }
    pending.add(copy(frame))
    if (frame.type == 1) { // TYPE_FRAME_END; serial is per information type, not a device/batch identity.
      complete = pending.map(::copy); pending.clear(); collecting = false
    }
    return true
  }
  fun invalidate() { abandon(pending.size + 1) }
  fun snapshot(): List<AdditionalInfoFrame>? = if (collecting) null else complete?.map(::copy)
}
