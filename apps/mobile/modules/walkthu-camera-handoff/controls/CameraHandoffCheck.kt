package expo.modules.walkthucamerahandoff

/** Authored state-machine controls only: no Android, CameraX or ARCore runtime. */
fun main() {
  var checks = 0
  fun verify(name: String, value: Boolean) { check(value) { name }; checks += 1 }
  class Fixture {
    var now = 10L
    val core = CameraHandoffCore({ now }, { "authored-process" })
    fun prepared(camera: String = "0", owner: String = "owner", request: String = "request"): ArcoreTicket {
      val ticket = checkNotNull(core.reserveArcore(owner, request))
      check(core.claimPreparation(ticket, "session") {})
      check(core.allocated(ticket))
      check(core.bindArcoreCamera(ticket, camera))
      return ticket
    }
    fun capture(camera: String = "0"): CaptureTicket {
      val ticket = checkNotNull(core.acquireCapture("capture"))
      check(core.beginCaptureBind(ticket))
      check(core.bindCapture(ticket, camera, "binding"))
      return ticket
    }
    fun close(ticket: CaptureTicket, state: String = "OPEN"): Boolean {
      check(core.observeCaptureNotClosed(ticket, "0", "binding", state))
      val epoch = checkNotNull(core.requestCaptureClose(ticket))
      return core.observeCaptureClosed(ticket, "0", "binding", epoch)
    }
  }
  run {
    val f = Fixture(); val t = f.prepared(); val r = checkNotNull(f.core.reservation(t))
    val proof = r["nativeProof"] as Map<*, *>
    verify("fresh-proof-is-no-registered-history", proof["kind"] == "fresh-broker-process-no-registered-camera-history")
    verify("fresh-does-not-assert-camera-absence", proof.containsKey("physicalCameraAbsence") && proof["physicalCameraAbsence"] == null)
    verify("fresh-selected-id-is-actual-native-id", r["selectedCameraId"] == "0")
    verify("same-owner-cannot-reserve-again", f.core.reserveArcore("owner", "request") == null)
    verify("capture-cannot-overlap-reserved-sdk", f.core.acquireCapture("other") == null)
    verify("wrong-session-cannot-resume", !f.core.beginResume(t, "other", "0"))
    verify("wrong-selected-camera-cannot-resume", !f.core.beginResume(t, "session", "1"))
    verify("exact-native-resume", f.core.beginResume(t, "session", "0"))
    verify("resume-cannot-start-twice", !f.core.beginResume(t, "session", "0"))
    verify("resume-completion", f.core.completedResume(t))
    verify("active-native-state", f.core.inspect(t.reservationId) == "active")
    verify("active-proof-not-republished-as-reserved", f.core.reservation(t) == null)
    verify("cancel-active-is-not-release", f.core.cancelReservation(t.reservationId) == "closing")
    verify("wrong-close-epoch-cannot-release", !f.core.confirmArcoreClosed(t, "other"))
    verify("actual-sdk-close-releases", f.core.confirmArcoreClosed(t, "session"))
    verify("released-inspection", f.core.inspect(t.reservationId) == "released")
    verify("repeat-cancel-idempotent", f.core.cancelReservation(t.reservationId) == "released")
    verify("old-ticket-cannot-release-again", !f.core.confirmArcoreClosed(t, "session"))
    val next = f.prepared()
    verify("no-reservation-id-reuse", next.reservationId != t.reservationId)
    verify("old-ticket-cannot-close-new-owner", !f.core.confirmArcoreClosed(t, "session"))
    verify("sdk-close-proof-preserved", ((f.core.reservation(next)!!["nativeProof"] as Map<*, *>)["kind"]) == "arcore-session-close")
  }
  run {
    val f = Fixture(); var cancelled = 0
    val t = f.core.reserveArcore("owner", "request")!!
    verify("claim-before-construction", f.core.claimPreparation(t, "session") { cancelled += 1 })
    verify("cancel-during-constructor-not-release", f.core.cancelReservation(t.reservationId) == "closing")
    verify("cancel-callback-once", cancelled == 1 && f.core.cancelReservation(t.reservationId) == "closing" && cancelled == 1)
    verify("late-allocated-resources-remain-owned", !f.core.allocated(t) && !f.core.confirmNeverAllocated(t))
    verify("cancelled-sdk-cannot-bind", !f.core.bindArcoreCamera(t, "0"))
    verify("cancelled-sdk-close-releases", f.core.confirmArcoreClosed(t, "session"))
  }
  run {
    val f = Fixture(); var cancelled = 0
    val t = f.core.reserveArcore("owner", "request")!!
    f.core.claimPreparation(t, "session") { cancelled += 1 }; f.core.allocated(t); f.core.bindArcoreCamera(t, "0")
    f.core.beginResume(t, "session", "0")
    verify("sync-cancel-during-blocked-main", f.core.cancelReservation(t.reservationId) == "closing" && cancelled == 1)
    verify("cancelled-resume-cannot-become-active", !f.core.completedResume(t))
    verify("cancelled-resume-retains-exclusive-owner", f.core.acquireCapture("other") == null)
    f.core.failArcoreClose(t)
    verify("sdk-close-failure-remains-unknown", f.core.inspect(t.reservationId) == "unknown-close-failure" && f.core.reserveArcore("next", "next") == null)
    verify("later-actual-close-can-recover", f.core.confirmArcoreClosed(t, "session"))
  }
  run {
    val f = Fixture(); val t = f.core.reserveArcore("owner", "request")!!
    verify("unclaimed-reservation-can-release", f.core.cancelReservation(t.reservationId) == "released")
    verify("released-reservation-cannot-start", !f.core.claimPreparation(t, "session") {})
    val n = f.core.reserveArcore("owner", "request")!!
    f.core.claimPreparation(n, "session") {}
    verify("constructor-failure-with-no-object-can-release", f.core.confirmNeverAllocated(n))
  }
  run {
    val f = Fixture(); val t = f.prepared()
    f.now += 30_000_000_000L
    verify("reservation-at-exact-ttl-admits", f.core.beginResume(t, "session", "0"))
    val g = Fixture(); val n = g.prepared(); g.now += 30_000_000_001L
    verify("reservation-after-ttl-rejects", !g.core.beginResume(n, "session", "0"))
    verify("expiry-never-releases-sdk", g.core.acquireCapture("other") == null && g.core.cancelReservation(n.reservationId) == "closing")
  }
  run {
    val f = Fixture(); val t = f.capture(); val epoch = f.core.requestCaptureClose(t)!!
    verify("preopen-initial-closed-is-not-release", !f.core.observeCaptureClosed(t, "0", "binding", epoch))
    verify("wrong-state-is-not-open", !f.core.observeCaptureNotClosed(t, "0", "binding", "UNKNOWN"))
    verify("wrong-camera-not-observed", !f.core.observeCaptureNotClosed(t, "1", "binding", "OPEN"))
    verify("wrong-binding-not-observed", !f.core.observeCaptureNotClosed(t, "0", "other", "OPEN"))
    verify("wrong-ticket-not-observed", !f.core.observeCaptureNotClosed(CaptureTicket(), "0", "binding", "OPEN"))
    verify("capture-blocks-sdk", f.core.reserveArcore("owner", "request") == null)
    f.core.observeCaptureNotClosed(t, "0", "binding", "OPEN")
    verify("wrong-close-request-not-release", !f.core.observeCaptureClosed(t, "0", "binding", "other"))
    verify("wrong-close-camera-not-release", !f.core.observeCaptureClosed(t, "1", "binding", epoch))
    verify("close-request-idempotent", f.core.requestCaptureClose(t) == epoch)
    f.core.failCaptureClose(t)
    verify("timeout-keeps-camera-owned", f.core.reserveArcore("owner", "request") == null)
    verify("later-native-closed-can-prove-release", f.core.observeCaptureClosed(t, "0", "binding", epoch))
    verify("old-capture-callback-cannot-release-twice", !f.core.observeCaptureClosed(t, "0", "binding", epoch))
    val r = f.prepared(); val proof = f.core.reservation(r)!!["nativeProof"] as Map<*, *>
    verify("actual-camera-closed-proof", proof["kind"] == "camerax-camera-state-closed" && proof["cameraId"] == "0")
  }
  run {
    val f = Fixture(); f.core.markUnbrokeredCameraUse()
    verify("foreign-use-cannot-claim-fresh", f.core.reserveArcore("owner", "request") == null)
    val t = f.capture(); verify("opening-closed-can-release-native-capture", f.close(t, "OPENING"))
    verify("opening-only-cannot-recover-foreign", f.core.reserveArcore("owner", "request") == null)
    val n = f.capture(); verify("real-open-after-foreign-then-close", f.close(n))
    verify("native-target-recovery-admits-sdk", f.core.reserveArcore("owner", "request") != null)
  }
  run {
    val f = Fixture(); val t = f.capture()
    f.core.observeCaptureNotClosed(t, "0", "binding", "OPEN")
    f.core.markUnbrokeredCameraUse()
    val epoch = f.core.requestCaptureClose(t)!!
    f.core.observeCaptureClosed(t, "0", "binding", epoch)
    verify("old-open-before-foreign-cannot-clear-history", f.core.reserveArcore("owner", "request") == null)
    val n = f.capture(); f.core.observeCaptureNotClosed(n, "0", "binding", "OPEN")
    f.core.markUnbrokeredCameraUse(); f.core.observeCaptureNotClosed(n, "0", "binding", "OPEN")
    val e = f.core.requestCaptureClose(n)!!; f.core.observeCaptureClosed(n, "0", "binding", e)
    verify("only-open-after-latest-foreign-can-recover", f.core.reserveArcore("owner", "request") != null)
  }
  run {
    val f = Fixture(); val t = f.prepared()
    f.core.markUnbrokeredCameraUse()
    verify("foreign-event-cancels-pending-sdk", !f.core.beginResume(t, "session", "0") && f.core.inspect(t.reservationId) == "closing")
    f.core.confirmArcoreClosed(t, "session")
    verify("sdk-close-does-not-fabricate-foreign-close", f.core.reserveArcore("owner", "request") == null)
  }
  run {
    val f = Fixture(); val t = f.capture(); f.close(t)
    val n = f.core.reserveArcore("owner", "request")!!; f.core.claimPreparation(n, "session") {}; f.core.allocated(n)
    verify("different-selected-camera-requires-new-proof", !f.core.bindArcoreCamera(n, "1"))
    verify("same-selected-camera-can-bind", f.core.bindArcoreCamera(n, "0"))
    verify("native-binding-is-immutable", !f.core.bindArcoreCamera(n, "0"))
  }
  run {
    val f = Fixture(); verify("invalid-owner-rejected", f.core.reserveArcore(" ", "request") == null)
    verify("oversize-request-rejected", f.core.reserveArcore("owner", "x".repeat(257)) == null)
    verify("unknown-token-does-not-release", f.core.cancelReservation("unknown") == "unknown")
    val t = f.prepared(); f.now -= 1
    verify("clock-rollback-seals-admission", !f.core.beginResume(t, "session", "0"))
    f.now = 100; verify("clock-seal-not-resettable-by-later-time", !f.core.beginResume(t, "session", "0"))
    val g = Fixture(); g.now = -1; verify("negative-clock-rejected", g.core.reserveArcore("owner", "request") == null)
  }
  println("authored-handoff-checks-passed=$checks; Android-loaded=false; hardware-qualified=false")
}
