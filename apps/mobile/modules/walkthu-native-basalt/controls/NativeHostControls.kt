// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** Authored pure production-state tests, not Binder/process/ELF runtime proof. */
fun main() {
  var passed = 0
  fun test(name: String, f: () -> Unit) { f(); passed++; println("PASS $name") }
  fun denied(f: () -> Unit) { var rejected = false; try { f() } catch(_: IllegalStateException) { rejected = true }; check(rejected) }
  fun gate(): OwnerGate = OwnerGate("epoch-a") { 100L }
  fun active(): OwnerGate = gate().also { it.admit("owner-a","epoch-a",1,"create",5000); it.complete("owner-a","epoch-a",1,"create") }
  test("one-create-actual-gate") { val g=active(); check(g.phase==OwnerGate.Phase.ACTIVE) }
  test("second-create-poisons") { val g=active(); denied { g.admit("owner-a","epoch-a",2,"create",5000) }; check(g.phase==OwnerGate.Phase.RETIRED) }
  test("foreign-owner-poisons") { val g=active(); denied { g.admit("owner-b","epoch-a",2,"submit",900) }; check(g.phase==OwnerGate.Phase.RETIRED) }
  test("stale-process-epoch-poisons") { val g=active(); denied { g.admit("owner-a","epoch-old",2,"submit",900) }; check(g.phase==OwnerGate.Phase.RETIRED) }
  test("repeated-request-poisons") { val g=active(); denied { g.admit("owner-a","epoch-a",1,"submit",900) } }
  test("skipped-request-poisons") { val g=active(); denied { g.admit("owner-a","epoch-a",3,"submit",900) } }
  test("one-flight-no-hidden-queue") { val g=active(); g.admit("owner-a","epoch-a",2,"submit",900); denied { g.admit("owner-a","epoch-a",3,"pump",900) } }
  test("valid-explicit-pump") { val g=active(); g.admit("owner-a","epoch-a",2,"submit",900); g.complete("owner-a","epoch-a",2,"submit"); g.admit("owner-a","epoch-a",3,"pump",900); g.complete("owner-a","epoch-a",3,"pump") }
  test("hard-deadline-on-result-reception") { var t=100L; val g=OwnerGate("epoch-a"){t}; g.admit("owner-a","epoch-a",1,"create",5000); t=5100; denied{g.complete("owner-a","epoch-a",1,"create")}; check(g.phase==OwnerGate.Phase.RETIRED) }
  test("clock-rollback-is-fatal") { var t=100L; val g=OwnerGate("epoch-a"){t}; g.admit("owner-a","epoch-a",1,"create",5000); t=99; denied{g.complete("owner-a","epoch-a",1,"create")} }
  test("watchdog-boundary") { var t=100L; val g=OwnerGate("epoch-a"){t}; g.admit("owner-a","epoch-a",1,"create",5000); t=5099; check(!g.overdue()); t=5100; check(g.overdue()) }
  test("modeled-death-withdraws-no-native-reentry") { val g=active(); g.poison("binder-death"); denied{g.admit("owner-a","epoch-a",2,"close",900)}; check(g.reason=="binder-death") }
  test("late-completion-after-poison-refused") { val g=active(); g.admit("owner-a","epoch-a",2,"submit",900); g.poison("delivery-failed"); denied{g.complete("owner-a","epoch-a",2,"submit")} }
  test("close-never-resets-process-gate") { val g=active(); g.admit("owner-a","epoch-a",2,"close",900); g.complete("owner-a","epoch-a",2,"close"); denied{g.admit("owner-a","epoch-a",3,"create",5000)} }
  test("pump-before-create-refused") { val g=gate(); denied{g.admit("owner-a","epoch-a",1,"pump",900)} }
  test("foreign-completion-poisons") { val g=active(); g.admit("owner-a","epoch-a",2,"submit",900); denied{g.complete("owner-b","epoch-a",2,"submit")} }
  test("proc-stat-names-with-spaces-and-parentheses") { val fields=MutableList(20){"0"}; fields[0]="S"; fields[19]="9007199254740993"; check(ProcessStat.startTicks("123 (space ) name) "+fields.joinToString(" "))=="9007199254740993") }
  test("malformed-process-evidence-is-unknown-not-absent") { var failed=false; try { ProcessStat.startTicks("unsupported") } catch(_: IllegalArgumentException){failed=true}; check(failed) }
  test("bind-and-create-share-one-five-second-budget") { var t=100L; val d=OperationDeadline(5000){t}; t=5000; check(d.remaining()==100L); t=5099; check(d.remaining()==1L); t=5100; denied{d.remaining()} }
  test("fulfilled-wait-observed-late-still-fails") { var t=100L; val d=OperationDeadline(5000){t}; t=5099; d.remaining(); val alreadyFulfilled=true; t=5101; check(alreadyFulfilled); denied{d.remaining()} }
  test("late-death-await-cannot-certify-disposal") { var t=100L; var probes=0; val e=observeLifecycleExit(OperationDeadline(1000){t},{t=1101;true},{probes++;true},{t+=it}); check(e.binderDeathObserved && !e.processExitObserved && e.reason=="unknown-late-or-clock-rollback" && probes==0) }
  test("late-pid-probe-cannot-certify-disposal") { var t=100L; val e=observeLifecycleExit(OperationDeadline(1000){t},{true},{t=1101;true},{t+=it}); check(e.binderDeathObserved && !e.processExitObserved && e.reason=="unknown-late-or-clock-rollback") }
  test("unsupported-pid-probe-stays-unknown") { var t=100L; val e=observeLifecycleExit(OperationDeadline(1000){t},{true},{null},{t+=it}); check(!e.processExitObserved && e.reason=="unknown-or-unsupported") }
  test("timely-death-and-original-pid-absence") { var t=100L; val e=observeLifecycleExit(OperationDeadline(1000){t},{t=200;true},{t=201;true},{t+=it}); check(e.binderDeathObserved && e.processExitObserved) }
  check(passed==24); println("NATIVE_HOST_CONTROLS 24/24")
}
