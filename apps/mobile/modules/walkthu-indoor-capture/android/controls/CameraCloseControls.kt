package expo.modules.walkthuindoorcapture

import expo.modules.walkthucamerahandoff.CameraHandoffCore

fun main() {
  var checks = 0
  fun test(value: Boolean) { check(value); checks++ }
  var ticks = 0L
  var ids = 0
  fun core() = CameraHandoffCore({ ++ticks }, { "process-${++ids}" })
  val broker = core()
  val first = CameraCloseParticipation.acquire(broker, "capture-1")!!
  test(CameraCloseParticipation.acquire(broker, "capture-2") == null)
  test(first.beginBind())
  test(!first.beginBind())
  test(first.bind("private-logical-0", "binding-1"))
  test(!first.bind("private-logical-1", "binding-2"))
  test(!first.observe("CLOSED"))
  test(!first.released)
  test(broker.reserveArcore("owner", "request-1") == null)
  test(!first.observe("OPEN"))
  test(!first.observe("CLOSED")) // Actual close before request still cannot qualify.
  test(first.requestClose())
  test(first.requestClose())
  test(!first.observe("unknown"))
  test(first.observe("CLOSED"))
  test(first.released)
  test(!first.observe("CLOSED"))
  val next = CameraCloseParticipation.acquire(broker, "capture-2")!!
  test(next.beginBind())
  test(next.bind("private-logical-0", "binding-2"))
  test(!first.observe("OPEN")) // Retired callback cannot affect the new binding.
  test(!next.observe("OPENING"))
  test(next.requestClose())
  next.failClose()
  test(!next.released)
  test(broker.reserveArcore("owner", "request-2") == null)
  test(next.observe("CLOSED")) // Timeout is unknown, not destruction of late proof.
  test(next.released)
  val reservation = broker.reserveArcore("owner", "request-3")
  test(reservation != null)
  test(CameraCloseParticipation.acquire(broker, "capture-3") == null)
  val fresh = core()
  val noOpen = CameraCloseParticipation.acquire(fresh, "capture-no-open")!!
  test(noOpen.beginBind())
  test(noOpen.bind("private-logical-0", "binding-no-open"))
  test(noOpen.requestClose())
  test(!noOpen.observe("CLOSED")) // Initial CLOSED cannot be promoted by stop.
  noOpen.failClose()
  test(fresh.reserveArcore("owner", "request-4") == null)
  test(CameraCloseParticipation.acquire(fresh, "capture-4") == null)
  val unbound = CameraCloseParticipation.acquire(core(), "capture-unbound")!!
  test(unbound.requestClose())
  test(unbound.released)
  test(!unbound.beginBind())
  test(!unbound.observe("OPEN"))
  test(!unbound.observe("CLOSED"))
  val partialBroker = core()
  val partial = CameraCloseParticipation.acquire(partialBroker, "partial-bind")!!
  test(partial.beginBind())
  test(!partial.requestClose()) // A thrown bind may have acquired resources.
  partial.failClose()
  test(CameraCloseParticipation.acquire(partialBroker, "partial-retry") == null)
  test(partialBroker.reserveArcore("owner", "partial-arcore") == null)
  println("{\"checks\":$checks,\"failed\":0,\"androidExecuted\":false,\"hardwareQualified\":false}")
}
