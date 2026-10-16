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
  fun validate() {
    require(width in 1..8192 && height in 1..8192)
    require(left >= 0 && top >= 0 && right <= width && bottom <= height && left < right && top < bottom)
    require(rowStride in 1..1048576 && pixelStride in 1..16)
    require(rotationDegrees == 0 || rotationDegrees == 90 || rotationDegrees == 180 || rotationDegrees == 270)
    require((width - 1L) * pixelStride < rowStride)
  }
}
internal data class GrayFrame(val width: Int, val height: Int, val bytes: ByteArray)

/** Unrotated cropped Y samples. Floor sampling and integer geometry are emitted verbatim. */
internal fun copyGray(source: ByteBuffer, geometry: ImageGeometry): GrayFrame {
  geometry.validate()
  val cropWidth = geometry.right - geometry.left
  val cropHeight = geometry.bottom - geometry.top
  val scale = minOf(1.0, 160.0 / cropWidth, 120.0 / cropHeight)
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
