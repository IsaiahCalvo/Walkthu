// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** One current reservation only. Discarded tokens never identify a replacement. */
internal class NativeLeaseGate<T : Any> {
  enum class Phase { RESERVED, CREATING, ACTIVE, CLOSING, CANCELLED, CLOSED }
  private data class Slot<T>(val token: String, var phase: Phase = Phase.RESERVED,
    var client: T? = null, var inFlight: Boolean = false)
  private var current: Slot<T>? = null
  fun reserve(token: String): Boolean {
    val s = current
    if(s != null && (s.inFlight || s.phase !in setOf(Phase.CANCELLED,Phase.CLOSED))) return false
    current = Slot(token); return true
  }
  fun isReserved(token: String) = current?.let { it.token == token && it.phase == Phase.RESERVED && !it.inFlight } == true
  fun beginCreate(token: String, client: T): Boolean {
    if(!isReserved(token)) return false
    current!!.apply { this.client = client; phase = Phase.CREATING; inFlight = true }; return true
  }
  fun begin(token: String, close: Boolean): T? {
    val s = current ?: return null
    if(s.token != token || s.phase != Phase.ACTIVE || s.inFlight) return null
    s.inFlight = true; if(close) s.phase = Phase.CLOSING
    return s.client
  }
  fun finish(token: String, client: T, create: Boolean, close: Boolean, success: Boolean): Boolean {
    val s = current ?: return false
    if(s.token != token || s.client !== client || !s.inFlight) return false
    s.inFlight = false
    val admitted = success && s.phase == (if(create) Phase.CREATING else if(close) Phase.CLOSING else Phase.ACTIVE)
    if(admitted) s.phase = if(close) Phase.CLOSED else Phase.ACTIVE
    else s.phase = Phase.CANCELLED
    return admitted
  }
  fun cancel(token: String): T? {
    val s = current ?: return null
    if(s.token != token) return null
    s.phase = Phase.CANCELLED; return s.client
  }
  fun cancelClient(client: T): String? {
    val s = current ?: return null
    if(s.client !== client) return null
    s.phase = Phase.CANCELLED; return s.token
  }
  fun cancelCurrent(): T? {
    val s = current ?: return null
    s.phase = Phase.CANCELLED; return s.client
  }
}
