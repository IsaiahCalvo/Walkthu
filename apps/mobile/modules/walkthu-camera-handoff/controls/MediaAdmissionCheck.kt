package expo.modules.walkthucamerahandoff

/** Actual pure broker media-admission controls; no Android/ARCore runtime. */
fun main() {
  var count = 0
  fun verify(name: String, value: Boolean) { check(value) { name }; count += 1 }
  class Fixture {
    var time = 10L
    val core = CameraHandoffCore({ time }, { "media-authored" })
    fun sdk(): ArcoreTicket {
      val t = core.reserveArcore("owner", "request")!!
      check(core.claimPreparation(t, "sdk") {})
      check(core.allocated(t)); check(core.bindArcoreCamera(t, "0"))
      return t
    }
  }
  run {
    val f = Fixture()
    verify("idle-media-admitted", f.core.prepareUnbrokeredCameraUse())
    verify("media-history-recorded-before-return", f.core.reserveArcore("owner", "request") == null)
    verify("repeated-idle-preparation-records-only-history", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.core.acquireCapture("capture")!!
    verify("capture-preparation-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.confirmCaptureNeverBound(t)
    verify("never-bound-native-release-allows-media-retry", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.core.reserveArcore("owner", "request")!!
    verify("unclaimed-sdk-reservation-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    verify("blocked-preparation-does-not-cancel-sdk", f.core.inspect(t.reservationId) == "reserved")
    f.core.cancelReservation(t.reservationId)
    verify("real-unallocated-release-allows-retry", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.core.reserveArcore("owner", "request")!!
    f.core.claimPreparation(t, "sdk") {}
    verify("constructor-pending-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.cancelReservation(t.reservationId)
    verify("cancel-is-not-native-close", !f.core.prepareUnbrokeredCameraUse())
    f.core.confirmNeverAllocated(t)
    verify("confirmed-no-allocation-allows-retry", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.sdk()
    verify("configured-sdk-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.beginResume(t, "sdk", "0")
    verify("resuming-sdk-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.completedResume(t)
    verify("active-sdk-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.cancelReservation(t.reservationId)
    verify("closing-sdk-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.failArcoreClose(t)
    verify("unknown-close-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    verify("actual-close-confirmation", f.core.confirmArcoreClosed(t, "sdk"))
    verify("only-actual-close-allows-media-retry", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.core.acquireCapture("capture")!!
    f.core.beginCaptureBind(t); f.core.bindCapture(t, "0", "binding")
    f.core.observeCaptureNotClosed(t, "0", "binding", "OPEN")
    verify("native-open-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    val epoch = f.core.requestCaptureClose(t)!!
    verify("native-unbind-request-does-not-release", !f.core.prepareUnbrokeredCameraUse())
    f.core.failCaptureClose(t)
    verify("native-close-timeout-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.core.observeCaptureClosed(t, "0", "binding", epoch)
    verify("matching-native-closed-allows-media", f.core.prepareUnbrokeredCameraUse())
  }
  run {
    val f = Fixture(); val t = f.sdk()
    f.time -= 1
    verify("clock-rollback-blocks-media", !f.core.prepareUnbrokeredCameraUse())
    f.time = 100
    verify("sealed-clock-cannot-admit-on-retry", !f.core.prepareUnbrokeredCameraUse())
    verify("failed-preparation-does-not-rewrite-owner-state", f.core.inspect(t.reservationId) == "configured")
  }
  println("authored-media-admission-checks-passed=$count; Android-loaded=false; hardware-qualified=false")
}
