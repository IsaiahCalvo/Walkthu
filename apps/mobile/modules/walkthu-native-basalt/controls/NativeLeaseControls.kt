// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** Actual production gate, authored clients only; no Android/JNI/process execution. */
fun main() {
  var passed = 0
  fun test(name: String, f: () -> Unit) { f(); passed++; println("PASS $name") }
  fun active(): Pair<NativeLeaseGate<Any>,Any> { val g=NativeLeaseGate<Any>(); val c=Any(); check(g.reserve("a"));check(g.beginCreate("a",c));check(g.finish("a",c,true,false,true));return Pair(g,c) }
  test("reserve-busy-preserves-current-owner") { val(g,c)=active();check(!g.reserve("b"));check(g.begin("a",false)===c) }
  test("cancel-before-queued-create-never-admits") { val g=NativeLeaseGate<Any>();g.reserve("a");g.cancel("a");check(!g.beginCreate("a",Any())) }
  test("replacement-reservation-denies-old-queued-create") { val g=NativeLeaseGate<Any>();g.reserve("a");g.cancel("a");check(g.reserve("b"));check(!g.beginCreate("a",Any()));check(g.isReserved("b")) }
  test("stale-withdraw-cannot-cancel-new-reservation") { val g=NativeLeaseGate<Any>();g.reserve("a");g.cancel("a");g.reserve("b");g.cancel("a");check(g.isReserved("b")) }
  test("cancelled-inflight-create-holds-slot-until-observed") { val g=NativeLeaseGate<Any>();val c=Any();g.reserve("a");g.beginCreate("a",c);g.cancel("a");check(!g.reserve("b"));check(!g.finish("a",c,true,false,true));check(g.reserve("b")) }
  test("foreign-completion-cannot-release-inflight-owner") { val(g,c)=active();g.begin("a",false);check(!g.finish("a",Any(),false,false,true));check(!g.reserve("b"));check(g.finish("a",c,false,false,true)) }
  test("one-flight-begin-rejects-pump-and-close") { val(g,c)=active();check(g.begin("a",false)===c);check(g.begin("a",false)==null);check(g.begin("a",true)==null) }
  test("old-close-cannot-select-new-client") { val(g,c)=active();g.begin("a",true);g.finish("a",c,false,true,true);g.reserve("b");val b=Any();g.beginCreate("b",b);g.finish("b",b,true,false,true);check(g.begin("a",true)==null);check(g.begin("b",false)===b) }
  test("replaced-old-client-callback-ignored") { val(g,c)=active();g.cancel("a");g.reserve("b");val b=Any();g.beginCreate("b",b);g.finish("b",b,true,false,true);check(g.cancelClient(c)==null);check(g.begin("b",false)===b) }
  test("cancel-during-submit-denies-fulfilled-success") { val(g,c)=active();g.begin("a",false);g.cancel("a");check(!g.finish("a",c,false,false,true));check(g.begin("a",false)==null) }
  test("failure-does-not-reset-same-lease") { val g=NativeLeaseGate<Any>();val c=Any();g.reserve("a");g.beginCreate("a",c);check(!g.finish("a",c,true,false,false));check(!g.beginCreate("a",c));check(g.begin("a",false)==null) }
  test("background-cancels-reservation-without-creating") { val g=NativeLeaseGate<Any>();g.reserve("a");check(g.cancelCurrent()==null);check(!g.isReserved("a"));check(!g.beginCreate("a",Any())) }
  check(passed==12);println("NATIVE_LEASE_CONTROLS 12/12")
}
