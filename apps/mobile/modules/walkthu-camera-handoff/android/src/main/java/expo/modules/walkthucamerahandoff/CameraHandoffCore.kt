package expo.modules.walkthucamerahandoff

/** Native-only tickets have reference identity. No JS API may construct or seal one. */
class CaptureTicket internal constructor()
class ArcoreTicket internal constructor(val reservationId: String)

/** One registered camera owner, one last close proof, one last release. No pose authority. */
class CameraHandoffCore(private val clock: () -> Long, private val unique: () -> String) {
  private data class Closed(val kind: String, val source: String, val binding: String, val camera: String, val receipt: Long)
  private class Capture(val ticket: CaptureTicket, val source: String, val prior: Closed?, val priorHistory: Boolean) {
    var bindingAttempted = false
    var camera: String? = null
    var binding: String? = null
    var sawNonClosed = false
    var close: String? = null
    var failed = false
    var openForeignRevision: Long? = null
  }
  private class Arcore(val ticket: ArcoreTicket, val owner: String, val request: String,
                       val prior: Closed?, val reservedAt: Long) {
    var session: String? = null
    var allocated = false
    var camera: String? = null
    var cancelled = false
    var phase = "reserved"
    var cancel: (() -> Unit)? = null
  }
  val processEpoch = unique()
  private var capture: Capture? = null
  private var arcore: Arcore? = null
  private var lastClosed: Closed? = null
  private var lastReleased: String? = null
  private var registeredCameraHistory = false
  private var foreignCameraHistory = false
  private var foreignRevision = 0L
  private var sealed = false
  private var watermark = -1L
  private var ordinal = 0L
  private fun nextEpoch(): String? {
    if (sealed || ordinal == Long.MAX_VALUE) { sealed = true; return null }
    ordinal += 1
    return "$processEpoch:$ordinal"
  }
  private fun identity(value: String) = value.isNotBlank() && value.length <= 256
  private fun now(): Long? {
    val value = clock()
    if (sealed || value < 0 || value < watermark) { sealed = true; return null }
    watermark = value
    return value
  }
  // Expiry cancels admission; it NEVER releases allocated/pending native resources.
  private fun expired(owner: Arcore, at: Long): Boolean = at - owner.reservedAt > 30_000_000_000L

  @Synchronized fun acquireCapture(sourceSessionEpoch: String): CaptureTicket? {
    if (now() == null || capture != null || arcore != null || !identity(sourceSessionEpoch)) return null
    val prior = lastClosed
    val priorHistory = registeredCameraHistory
    registeredCameraHistory = true
    lastClosed = null
    return CaptureTicket().also { capture = Capture(it, sourceSessionEpoch, prior, priorHistory) }
  }
  /** Call immediately BEFORE any bind attempt; stale callbacks cannot start after cancellation. */
  @Synchronized fun beginCaptureBind(ticket: CaptureTicket): Boolean {
    val active = capture ?: return false
    if (now() == null || active.ticket !== ticket || active.bindingAttempted || active.failed || active.close != null) return false
    active.bindingAttempted = true
    return true
  }
  /** Only proven never-attempted native preparation can release without a CLOSED callback. */
  @Synchronized fun confirmCaptureNeverBound(ticket: CaptureTicket): Boolean {
    val active = capture ?: return false
    if (now() == null || active.ticket !== ticket || active.bindingAttempted || active.camera != null) return false
    lastClosed = active.prior
    registeredCameraHistory = active.priorHistory || foreignCameraHistory
    capture = null
    return true
  }
  @Synchronized fun bindCapture(ticket: CaptureTicket, cameraId: String, bindingEpoch: String): Boolean {
    val active = capture ?: return false
    if (now() == null || active.ticket !== ticket || !active.bindingAttempted || active.camera != null || !identity(cameraId) || !identity(bindingEpoch)) return false
    active.camera = cameraId; active.binding = bindingEpoch
    return true
  }
  /** Only real matching OPEN can recover foreign history; OPENING/CLOSING cannot. */
  @Synchronized fun observeCaptureNotClosed(ticket: CaptureTicket, cameraId: String, bindingEpoch: String, state: String): Boolean {
    val active = capture ?: return false
    if (now() == null || active.ticket !== ticket || active.camera != cameraId || active.binding != bindingEpoch || active.failed ||
      state !in setOf("OPENING", "OPEN", "CLOSING")) return false
    active.sawNonClosed = true
    if (state == "OPEN") active.openForeignRevision = foreignRevision
    return true
  }
  @Synchronized fun requestCaptureClose(ticket: CaptureTicket): String? {
    val active = capture ?: return null
    if (now() == null || active.ticket !== ticket || active.failed || active.camera == null) return null
    if (active.close == null) active.close = nextEpoch()
    return active.close
  }
  /** Initial pre-open CLOSED, wrong ticket/ID/epoch and close failure never seal a proof. */
  @Synchronized fun observeCaptureClosed(ticket: CaptureTicket, cameraId: String, bindingEpoch: String, closeEpoch: String): Boolean {
    val at = now() ?: return false
    val active = capture ?: return false
    if (active.ticket !== ticket || active.camera != cameraId || active.binding != bindingEpoch ||
      active.close != closeEpoch || !active.sawNonClosed) return false
    lastClosed = Closed("camerax-camera-state-closed", active.source, bindingEpoch, cameraId, at)
    // This proves the selected logical target was natively owned after the last
    // unbrokered event, then closed. It does not fabricate ExpoCamera CLOSED.
    if (active.openForeignRevision == foreignRevision) foreignCameraHistory = false
    capture = null
    return true
  }
  /** Retain ownership after timeout/error. A later exact native CLOSED can still prove release. */
  @Synchronized fun failCaptureClose(ticket: CaptureTicket) {
    if (capture?.ticket === ticket) capture?.failed = true
  }
  /** Admit a media-camera mount only after native owners are actually gone.
   * This records foreign history; it is neither a native close assertion nor an ExpoCamera lease.
   */
  @Synchronized fun prepareUnbrokeredCameraUse(): Boolean {
    if (now() == null || capture != null || arcore != null) return false
    if (foreignRevision == Long.MAX_VALUE) { sealed = true; return false }
    foreignCameraHistory = true
    foreignRevision += 1
    registeredCameraHistory = true
    return true
  }
  /** This can only tighten admission. Diagnostic compatibility; NOT permission to mount a camera. */
  fun markUnbrokeredCameraUse() {
    val cancel = synchronized(this) {
      foreignCameraHistory = true
      if (foreignRevision == Long.MAX_VALUE) sealed = true else foreignRevision += 1
      registeredCameraHistory = true
      arcore?.ticket?.reservationId
    }
    if (cancel != null) cancelReservation(cancel)
  }

  @Synchronized fun reserveArcore(ownerScope: String, requestId: String): ArcoreTicket? {
    val at = now() ?: return null
    if (foreignCameraHistory || capture != null || arcore != null || !identity(ownerScope) || !identity(requestId)) return null
    if (registeredCameraHistory && lastClosed == null) return null
    val epoch = nextEpoch() ?: return null
    return ArcoreTicket(epoch).also { arcore = Arcore(it, ownerScope, requestId, lastClosed, at) }
  }
  /** Bind cancellation BEFORE Session construction. Only the native adapter may call this. */
  @Synchronized fun claimPreparation(ticket: ArcoreTicket, sessionEpoch: String, cancel: () -> Unit): Boolean {
    val at = now() ?: return false
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.cancelled || active.phase != "reserved" || expired(active, at) || !identity(sessionEpoch)) return false
    active.session = sessionEpoch; active.cancel = cancel; active.phase = "preparing"
    return true
  }
  @Synchronized fun allocated(ticket: ArcoreTicket): Boolean {
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.session == null) return false
    active.allocated = true
    return !active.cancelled
  }
  /** Exact CameraConfig.cameraId, not caller selection or physical sensor identity. */
  @Synchronized fun bindArcoreCamera(ticket: ArcoreTicket, cameraId: String): Boolean {
    val at = now() ?: return false
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.phase != "preparing" || !active.allocated || active.cancelled || expired(active, at) || !identity(cameraId) ||
      active.prior?.camera?.let { it != cameraId } == true) return false
    active.camera = cameraId; active.phase = "configured"
    return true
  }
  @Synchronized fun beginResume(ticket: ArcoreTicket, sessionEpoch: String, actualCameraId: String): Boolean {
    val at = now() ?: return false
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.cancelled || active.phase != "configured" || expired(active, at) ||
      active.session != sessionEpoch || active.camera != actualCameraId) return false
    active.phase = "resuming"
    return true
  }
  @Synchronized fun completedResume(ticket: ArcoreTicket): Boolean {
    val active = arcore ?: return false
    if (now() == null || active.ticket !== ticket || active.cancelled || active.phase != "resuming") return false
    active.phase = "active"
    registeredCameraHistory = true
    return true
  }
  /** Synchronous sticky cancellation may race a MAIN-thread resume. It never falsely confirms close. */
  fun cancelReservation(reservationId: String): String {
    var callback: (() -> Unit)? = null
    val state = synchronized(this) {
      val active = arcore
      if (active == null || active.ticket.reservationId != reservationId) return@synchronized if (lastReleased == reservationId) "released" else "unknown"
      if (!active.cancelled) { active.cancelled = true; callback = active.cancel }
      if (active.session == null) { lastReleased = reservationId; arcore = null; return@synchronized "released" }
      if (active.phase != "unknown-close-failure") active.phase = "closing"
      if (active.phase == "unknown-close-failure") "unknown" else "closing"
    }
    callback?.invoke()
    return state
  }
  /** Session constructor failed without yielding resources. Never use after allocated(). */
  @Synchronized fun confirmNeverAllocated(ticket: ArcoreTicket): Boolean {
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.allocated) return false
    lastReleased = ticket.reservationId; arcore = null
    return true
  }
  /** Called only AFTER SDK Session.close returns; even cancelled/resuming resources stay owned until then. */
  @Synchronized fun confirmArcoreClosed(ticket: ArcoreTicket, sessionEpoch: String): Boolean {
    val at = now() ?: return false
    val active = arcore ?: return false
    if (active.ticket !== ticket || active.session != sessionEpoch || !active.allocated) return false
    if (active.camera != null) lastClosed = Closed("arcore-session-close", sessionEpoch, ticket.reservationId, active.camera!!, at)
    lastReleased = ticket.reservationId; arcore = null
    return true
  }
  @Synchronized fun failArcoreClose(ticket: ArcoreTicket) {
    if (arcore?.ticket === ticket) { arcore?.cancelled = true; arcore?.phase = "unknown-close-failure" }
  }
  @Synchronized fun ticket(reservationId: String): ArcoreTicket? = arcore?.takeIf { it.ticket.reservationId == reservationId }?.ticket
  @Synchronized fun inspect(reservationId: String): String =
    arcore?.takeIf { it.ticket.reservationId == reservationId }?.phase ?: if (lastReleased == reservationId) "released" else "unknown"

  @Synchronized fun reservation(ticket: ArcoreTicket): Map<String, Any?>? {
    val active = arcore ?: return null
    val at = now() ?: return null
    if (active.ticket !== ticket || active.cancelled || active.phase != "configured" || active.camera == null || expired(active, at)) return null
    val proof = active.prior
    return mapOf("reservationId" to ticket.reservationId, "ownerScope" to active.owner, "requestId" to active.request,
      "selectedCameraId" to active.camera, "nativeProof" to if (proof == null) mapOf(
        "kind" to "fresh-broker-process-no-registered-camera-history", "brokerProcessEpoch" to processEpoch,
        "receiptElapsedRealtimeNs" to active.reservedAt.toString(), "physicalCameraAbsence" to null,
      ) else mapOf("kind" to proof.kind, "sourceSessionEpoch" to proof.source,
        "cameraBindingEpoch" to proof.binding, "cameraId" to proof.camera, "receiptElapsedRealtimeNs" to proof.receipt.toString()))
  }
}
