package expo.modules.walkthuindoorcapture

import expo.modules.walkthucamerahandoff.CameraHandoffCore
import expo.modules.walkthucamerahandoff.CaptureTicket

/** Native object authority only; no JS token or timeout can manufacture CLOSED. */
class CameraCloseParticipation private constructor(
  private val broker: CameraHandoffCore,
  private val ticket: CaptureTicket,
) {
  companion object {
    fun acquire(broker: CameraHandoffCore, sourceSessionEpoch: String): CameraCloseParticipation? =
      broker.acquireCapture(sourceSessionEpoch)?.let { CameraCloseParticipation(broker, it) }
  }
  private var bindAttempted = false
  private var camera: String? = null
  private var binding: String? = null
  private var closeEpoch: String? = null
  var released = false
    private set

  fun beginBind(): Boolean {
    if (released || bindAttempted || !broker.beginCaptureBind(ticket)) return false
    bindAttempted = true
    return true
  }
  fun bind(actualLogicalCameraId: String, bindingEpoch: String): Boolean {
    if (!bindAttempted || camera != null || !broker.bindCapture(ticket, actualLogicalCameraId, bindingEpoch)) return false
    camera = actualLogicalCameraId
    binding = bindingEpoch
    return true
  }
  fun observe(state: String): Boolean {
    val id = camera ?: return false
    val epoch = binding ?: return false
    if (released) return false
    if (state == "CLOSED") {
      val request = closeEpoch ?: return false
      released = broker.observeCaptureClosed(ticket, id, epoch, request)
      return released
    }
    if (state in setOf("OPENING", "OPEN", "CLOSING")) broker.observeCaptureNotClosed(ticket, id, epoch, state)
    return false
  }
  fun requestClose(): Boolean {
    if (released) return true
    if (!bindAttempted) {
      released = broker.confirmCaptureNeverBound(ticket)
      return released
    }
    if (closeEpoch == null) closeEpoch = broker.requestCaptureClose(ticket)
    return closeEpoch != null
  }
  fun failClose() { if (!released) broker.failCaptureClose(ticket) }
}
