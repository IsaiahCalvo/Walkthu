package expo.modules.walkthuindoorcapture

import java.nio.ByteBuffer

/** Authored JVM controls only. No Android/API/frame/estimator qualification. */
fun main() {
  var checks = 0
  fun verify(value: Boolean) { check(value); checks += 1 }
  fun rejects(block: () -> Unit) {
    var rejected = false
    try { block() } catch (_: IllegalArgumentException) { rejected = true }
    verify(rejected)
  }
  val clock = SourceClock()
  verify(clock.admit(9007199254740993L))
  verify(!clock.admit(9007199254740993L) && !clock.invalid)
  verify(clock.admit(9007199254740994L))
  verify(!clock.admit(9007199254740992L) && clock.invalid)
  verify(!clock.admit(9007199254740995L))
  val negative = SourceClock()
  verify(!negative.admit(-1L) && negative.invalid)
  val maximum = SourceClock()
  verify(maximum.admit(Long.MAX_VALUE - 1) && maximum.admit(Long.MAX_VALUE))
  val generation = Generation()
  val old = generation.advance()
  verify(generation.owns(old))
  generation.advance()
  verify(!generation.owns(old))
  val mailbox = Mailbox<Int>(2)
  verify(mailbox.offer(1) == MailboxOffer(true, true))
  verify(mailbox.offer(2) == MailboxOffer(true, false))
  verify(mailbox.offer(3) == MailboxOffer(false, false) && mailbox.dropped == 1L)
  verify(mailbox.size() == 2 && mailbox.take() == 1)
  verify(mailbox.finishDrain())
  verify(mailbox.take() == 2 && !mailbox.finishDrain())
  verify(mailbox.offer(4).schedule)
  mailbox.close()
  verify(mailbox.size() == 0 && mailbox.take() == null && !mailbox.finishDrain())
  verify(!mailbox.offer(5).accepted)
  val ack = AckWindow("session:frame0")
  val first = ack.claim()!!
  verify(ack.claim() == null && ack.dropped == 1L)
  verify(!ack.acknowledge("wrong-token") && ack.owns(first))
  verify(ack.acknowledge(first) && !ack.acknowledge(first))
  verify(ack.claim() != first)
  verify(!AckWindow("new-epoch").acknowledge(first))
  val canceled = AckWindow("transport")
  val unpublished = canceled.claim()!!
  verify(canceled.withdrawUnpublished(unpublished) && !canceled.acknowledge(unpublished))
  verify(canceled.claim() != unpublished)
  val join = TimestampJoin(2)
  fun result(ns: Long, number: Long = ns) = ResultMetadata(ns, number, mapOf("exposureDurationNs" to "123"))
  verify(join.offer(result(9007199254740993L)))
  verify(join.take(9007199254740992L) == null)
  verify(join.take(9007199254740993L)?.timestampNs == 9007199254740993L)
  verify(join.take(9007199254740993L) == null)
  join.offer(result(1)); join.offer(result(2)); join.offer(result(3))
  verify(join.size() == 2 && join.dropped == 1L && join.take(1) == null)
  verify(!join.offer(result(2)) && !join.invalid)
  verify(!join.offer(result(2, 99)) && join.invalid && join.take(2) == null)
  verify(!join.offer(result(4)))
  rejects { TimestampJoin(65) }
  val ownedFields = mutableMapOf<String, Any?>("value" to "before")
  val copied = TimestampJoin()
  copied.offer(ResultMetadata(1, 1, ownedFields)); ownedFields["value"] = "after"
  verify(copied.take(1)?.fields?.get("value") == "before")

  // Offset + row padding + pixel stride + crop, without changing caller buffer state.
  val source = ByteBuffer.allocate(4 + 5 * 16)
  source.position(4)
  for (y in 0 until 5) for (x in 0 until 6) source.put(4 + y * 16 + x * 2, (y * 10 + x).toByte())
  val cropped = copyGray(source, ImageGeometry(6, 5, 1, 1, 5, 4, 16, 2, 90))
  verify(cropped.width == 4 && cropped.height == 3)
  verify(cropped.bytes.map { it.toInt() } == listOf(11,12,13,14,21,22,23,24,31,32,33,34))
  verify(source.position() == 4 && source.limit() == 84)
  source.put(4 + 16 + 2, 100)
  verify(cropped.bytes[0].toInt() == 11)
  val wide = ByteBuffer.allocate(640 * 360)
  for (y in 0 until 360) for (x in 0 until 640) wide.put(y * 640 + x, (x % 127).toByte())
  val scaled = copyGray(wide, ImageGeometry(640, 360, 0, 0, 640, 360, 640, 1, 0))
  verify(scaled.width == 160 && scaled.height == 90 && scaled.bytes.size == 14400)
  verify(scaled.bytes[0] == wide.get(2 * 640 + 2))
  val tall = copyGray(ByteBuffer.allocate(120 * 640), ImageGeometry(120,640,0,0,120,640,120,1,270))
  verify(tall.width == 22 && tall.height == 120 && tall.bytes.size <= 19200)
  rejects { copyGray(ByteBuffer.allocate(4), ImageGeometry(6,5,0,0,6,5,16,2,0)) }
  rejects { copyGray(source, ImageGeometry(6,5,1,1,7,4,16,2,0)) }
  rejects { copyGray(source, ImageGeometry(6,5,1,1,5,4,3,2,0)) }
  rejects { copyGray(source, ImageGeometry(6,5,1,1,5,4,16,2,45)) }
  rejects { copyGray(source, ImageGeometry(Int.MAX_VALUE,5,1,1,5,4,16,2,0)) }
  verify(increment(Long.MAX_VALUE) == Long.MAX_VALUE)
  verify(addCount(Long.MAX_VALUE - 2, 5) == Long.MAX_VALUE)
  verify(addCount(10, 16) == 26L)
  rejects { addCount(1, -1) }
  val observations = ObservationCounter(9007199254740990L)
  verify(observations.next() == 9007199254740991L && observations.next() == null)
  rejects { ObservationCounter(-1) }
  var reads = 0
  val unavailable = readNativeClock(null, { true }, { reads += 1; 12 })
  verify(unavailable["status"] == "unavailable" && unavailable["valueNs"] == null && reads == 0)
  verify(readNativeClock("old", { false }, { error("must not read") })["sessionEpoch"] == null)
  var current = true
  val changed = readNativeClock("old", { current }, { current = false; 9007199254740993L })
  verify(changed["status"] == "unavailable" && changed["valueNs"] == null && changed["sessionEpoch"] == null)
  verify(readNativeClock("session", { true }, { Long.MAX_VALUE })["valueNs"] == Long.MAX_VALUE.toString())
  verify(readNativeClock("session", { true }, { 9007199254740993L })["valueNs"] == "9007199254740993")
  verify(readNativeClock("session", { true }, { -1 })["status"] == "failed")
  verify(readNativeClock("session", { true }, { throw IllegalStateException("authored") })["reason"] == "native-clock-read-failed")
  verify(readNativeClock("session", { true }, { 0 })["valueNs"] == "0")

  fun info(type: Int, ordinal: Long, values: List<Double>? = null) = AdditionalInfoFrame(type, 7, ordinal, 9007199254740993L, values, null)
  val additional = AdditionalInfoFrames()
  verify(additional.snapshot() == null)
  verify(additional.offer(info(0, 1)) && additional.snapshot() == null)
  val floats = mutableListOf(1.0, 2.0)
  verify(additional.offer(info(65539, 2, floats)))
  floats[0] = 99.0
  verify(additional.offer(info(1, 3)))
  verify(additional.snapshot()!![1].floatValues == listOf(1.0, 2.0))
  verify(additional.snapshot()!![1].receiptElapsedRealtimeNs.toString() == "9007199254740993")
  verify(additional.offer(info(0, 4)) && additional.snapshot() == null)
  verify(additional.offer(info(65536, 5, listOf(.01, .002))) && additional.offer(info(1, 6)))
  verify(!additional.offer(info(65539, 7)) && additional.snapshot() == null)
  verify(additional.dropped == 1L)
  val short = AdditionalInfoFrames(2)
  verify(short.offer(info(0, 1)) && short.offer(info(65539, 2)))
  verify(!short.offer(info(1, 3)) && short.snapshot() == null && short.dropped == 3L)
  verify(short.offer(info(0, 4)) && short.offer(info(1, 5)) && short.snapshot()?.size == 2)
  verify(!short.offer(info(0, 5)) && short.snapshot() == null)
  val malformed = AdditionalInfoFrames()
  verify(malformed.offer(info(0, 1)))
  verify(!malformed.offer(info(65539, 2, listOf(Double.NaN))) && malformed.snapshot() == null)
  verify(malformed.offer(info(0, 3)))
  verify(!malformed.offer(info(65539, 4, List(65) { 0.0 })) && malformed.snapshot() == null)
  rejects { AdditionalInfoFrames(17) }
  val privateVendor = AdditionalInfoFrames()
  privateVendor.offer(info(0, 1)); privateVendor.offer(info(1, 2))
  verify(!privateVendor.offer(info(131072, 3, listOf(12345.0))) && privateVendor.snapshot() == null)

  println("{\"evidence\":\"authored-platform-independent-JVM-controls\",\"checks\":$checks,\"failed\":0,\"cameraApiExecuted\":false}")
}
