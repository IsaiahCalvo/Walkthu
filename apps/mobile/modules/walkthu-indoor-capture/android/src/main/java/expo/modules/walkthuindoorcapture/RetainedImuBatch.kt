// SPDX-License-Identifier: MIT
package expo.modules.walkthuindoorcapture

/** The existing 32-sample producer buffer survives a delayed transport ACK.
 * Source records are never replaced or retimed. Overflow remains an actual loss.
 */
internal class RetainedImuBatch<T>(private val acknowledgements: AckWindow) {
  companion object {
    const val CAPACITY = 32
    const val POLICY = "retain-pending-32/v1"
  }
  data class Delivery<T>(val token: String, val samples: List<T>)
  private val samples = ArrayList<T>(CAPACITY)
  private var lastDispatchNs = 0L
  var droppedSamples = 0L
    private set

  @Synchronized fun offer(sample: T): Boolean {
    if (samples.size == CAPACITY) {
      droppedSamples = increment(droppedSamples)
      return false
    }
    samples.add(sample)
    return true
  }

  @Synchronized fun takeReady(receiptNs: Long): Delivery<T>? {
    require(receiptNs >= lastDispatchNs)
    if (samples.isEmpty() || (samples.size < 16 && receiptNs - lastDispatchNs < 25_000_000L)) return null
    val token = acknowledgements.claimIfAvailable() ?: return null
    val owned = samples.toList()
    samples.clear()
    lastDispatchNs = receiptNs
    return Delivery(token, owned)
  }

  @Synchronized fun size(): Int = samples.size
}
