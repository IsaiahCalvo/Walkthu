// SPDX-License-Identifier: MIT
package expo.modules.walkthuindoorcapture

/** Exercises the production buffer with authored source records, never a sensor. */
fun main() {
  var checks = 0
  fun verify(value: Boolean) { check(value); checks++ }
  data class Record(val ordinal: Long, val sourceNs: Long)
  val origin = 9007199254740993L
  val acknowledgements = AckWindow("retention:imu")
  val batch = RetainedImuBatch<Record>(acknowledgements)
  verify(batch.takeReady(origin) == null && batch.size() == 0)
  val first = Record(1, origin)
  verify(batch.offer(first))
  val initial = batch.takeReady(origin)!!
  verify(initial.samples == listOf(first) && batch.size() == 0)
  // Ten callbacks continue during a 50ms transport delay. Deferral loses nothing.
  val retained = (2L..11L).map { Record(it, origin + (it - 1) * 5_000_000L) }
  for (record in retained) {
    verify(batch.offer(record))
    verify(batch.takeReady(record.sourceNs) == null)
  }
  verify(batch.size() == 10 && batch.droppedSamples == 0L && acknowledgements.dropped == 0L)
  verify(!acknowledgements.acknowledge("foreign") && batch.takeReady(origin + 55_000_000L) == null)
  verify(acknowledgements.acknowledge(initial.token))
  val delayed = batch.takeReady(origin + 55_000_000L)!!
  verify(delayed.samples == retained && delayed.token != initial.token)
  verify(initial.samples == listOf(first) && batch.size() == 0)
  verify(!acknowledgements.acknowledge(initial.token))

  // A genuinely stalled consumer exhausts the same32 slots and records real loss.
  val full = (12L..43L).map { Record(it, origin + (it - 1) * 5_000_000L) }
  full.forEach { verify(batch.offer(it)); verify(batch.takeReady(it.sourceNs) == null) }
  verify(batch.size() == 32 && batch.droppedSamples == 0L && acknowledgements.dropped == 0L)
  verify(!batch.offer(Record(44, origin + 215_000_000L)))
  verify(batch.size() == 32 && batch.droppedSamples == 1L)
  verify(batch.takeReady(origin + 215_000_000L) == null && acknowledgements.dropped == 0L)
  verify(acknowledgements.acknowledge(delayed.token))
  val recovered = batch.takeReady(origin + 220_000_000L)!!
  verify(recovered.samples == full && recovered.samples.size == 32 && batch.size() == 0)
  verify(batch.droppedSamples == 1L && batch.takeReady(origin + 225_000_000L) == null)
  verify(delayed.samples == retained)
  verify(acknowledgements.acknowledge(recovered.token))

  // Preserve the existing25ms or16-record dispatch threshold after a real ACK.
  val next = Record(45, origin + 225_000_000L)
  verify(batch.offer(next) && batch.takeReady(origin + 244_999_999L) == null)
  val timed = batch.takeReady(origin + 245_000_000L)!!
  verify(timed.samples == listOf(next))
  verify(acknowledgements.acknowledge(timed.token))
  val burst = (46L..61L).map { Record(it, origin + 245_000_000L + it) }
  burst.forEach { verify(batch.offer(it)) }
  val counted = batch.takeReady(origin + 245_000_100L)!!
  verify(counted.samples == burst && counted.samples.size == 16)
  verify(batch.droppedSamples == 1L && acknowledgements.dropped == 0L)
  verify(batch.takeReady(origin + 300_000_000L) == null)
  var rejected = false
  try { batch.takeReady(origin) } catch (_: IllegalArgumentException) { rejected = true }
  verify(rejected)
  // Earlier-owner callbacks cannot release this owner's publication.
  val replacement = AckWindow("replacement:imu")
  verify(!replacement.acknowledge(counted.token))
  verify(acknowledgements.owns(counted.token))
  verify(RetainedImuBatch.CAPACITY == 32 && RetainedImuBatch.POLICY == "retain-pending-32/v1")
  println("$checks production retained-IMU assertions passed; authored only")
}
