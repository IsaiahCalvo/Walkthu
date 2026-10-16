package expo.modules.walkthucamerahandoff

/** Native-only pre-bind cancellation controls. No Android/CameraX/ARCore runtime. */
fun main() {
  var count = 0
  fun verify(name: String, ok: Boolean) { check(ok) { name }; count += 1 }
  fun core() = CameraHandoffCore({ 10L }, { "prebind-authored" })
  run {
    val c = core(); val t = c.acquireCapture("capture")!!
    verify("preparation-blocks-other-owner", c.reserveArcore("owner", "request") == null)
    verify("never-attempted-can-release", c.confirmCaptureNeverBound(t))
    verify("old-never-bound-ticket-cannot-release-twice", !c.confirmCaptureNeverBound(t))
    verify("late-async-bind-callback-cannot-start", !c.beginCaptureBind(t))
    val a = c.reserveArcore("owner", "request")!!
    c.claimPreparation(a, "sdk") {}; c.allocated(a); c.bindArcoreCamera(a, "0")
    verify("fresh-history-restored-without-invented-close", ((c.reservation(a)!!["nativeProof"] as Map<*, *>)["kind"]) == "fresh-broker-process-no-registered-camera-history")
  }
  run {
    val c = core(); val t = c.acquireCapture("capture")!!
    verify("cannot-bind-without-attempt-marker", !c.bindCapture(t, "0", "binding"))
    verify("wrong-ticket-cannot-mark-attempt", !c.beginCaptureBind(CaptureTicket()))
    verify("first-attempt-marker", c.beginCaptureBind(t))
    verify("second-attempt-marker-rejected", !c.beginCaptureBind(t))
    verify("attempt-with-no-returned-camera-is-not-never-bound", !c.confirmCaptureNeverBound(t))
    verify("attempted-unknown-retains-exclusive-owner", c.reserveArcore("owner", "request") == null)
    verify("actual-returned-camera-can-bind", c.bindCapture(t, "0", "binding"))
    verify("bound-camera-not-never-bound", !c.confirmCaptureNeverBound(t))
  }
  run {
    val c = core(); val t = c.acquireCapture("capture")!!
    c.markUnbrokeredCameraUse()
    verify("never-bound-release-after-foreign-is-mechanical", c.confirmCaptureNeverBound(t))
    verify("new-foreign-history-not-cleared", c.reserveArcore("owner", "request") == null)
    val n = c.acquireCapture("new-capture")!!
    verify("old-ticket-cannot-release-new-preparation", !c.confirmCaptureNeverBound(t))
    verify("new-native-preparation-remains-live", c.beginCaptureBind(n))
  }
  run {
    val c = core(); val t = c.acquireCapture("capture")!!
    c.beginCaptureBind(t); c.bindCapture(t, "0", "binding")
    c.observeCaptureNotClosed(t, "0", "binding", "OPEN")
    val e = c.requestCaptureClose(t)!!; c.observeCaptureClosed(t, "0", "binding", e)
    val n = c.acquireCapture("later")!!; c.confirmCaptureNeverBound(n)
    val a = c.reserveArcore("owner", "request")!!
    c.claimPreparation(a, "sdk") {}; c.allocated(a); c.bindArcoreCamera(a, "0")
    val proof = c.reservation(a)!!["nativeProof"] as Map<*, *>
    verify("prior-real-close-proof-restored", proof["kind"] == "camerax-camera-state-closed" && proof["sourceSessionEpoch"] == "capture")
  }
  run {
    val c = core(); val t = c.acquireCapture("capture")!!
    c.failCaptureClose(t)
    verify("pre-provider-error-with-no-bind-attempt-can-release", c.confirmCaptureNeverBound(t))
    verify("recovered-never-attempted-preparation-can-be-retried", c.acquireCapture("retry") != null)
  }
  println("authored-prebind-checks-passed=$count; Android-loaded=false; hardware-qualified=false")
}
