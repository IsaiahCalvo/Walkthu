// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import java.util.concurrent.TimeoutException

internal data class ExitEvidence(val binderDeathObserved: Boolean, val processExitObserved: Boolean, val reason: String)

/** Pure observation composition; late/unsupported evidence never certifies disposal. */
internal fun observeLifecycleExit(budget: OperationDeadline, awaitDeath: (Long) -> Boolean,
  probeOriginalProcessAbsent: () -> Boolean?, sleep: (Long) -> Unit): ExitEvidence {
  var death = false
  try {
    death = awaitDeath(budget.remaining())
    budget.remaining() // A future observed after the lifecycle cap is insufficient.
    if(!death) return ExitEvidence(false,false,"unknown-binder-death")
    while(true) {
      budget.remaining()
      val absent = probeOriginalProcessAbsent()
      budget.remaining() // Includes the actual PID/start-tick observation itself.
      if(absent == null) return ExitEvidence(death,false,"unknown-or-unsupported")
      if(absent) return ExitEvidence(death,true,"original-pid-start-tick-absent").also { budget.remaining() }
      sleep(minOf(5,budget.remaining()))
    }
  } catch(_: TimeoutException) { return ExitEvidence(death,false,"unknown-late-or-clock-rollback") }
  catch(_: IllegalStateException) { return ExitEvidence(death,false,"unknown-late-or-clock-rollback") }
  catch(e: InterruptedException) { Thread.currentThread().interrupt(); return ExitEvidence(death,false,"unknown-interrupted") }
  catch(_: Exception) { return ExitEvidence(death,false,"unknown-exit-observation-failed") }
}
