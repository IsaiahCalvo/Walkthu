// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** Pure state machine; only the Service main thread admits requests. No recovery. */
internal class OwnerGate(val epoch: String, private val clock: () -> Long) {
  enum class Phase { FRESH, CREATING, ACTIVE, CLOSING, RETIRED }
  @Volatile var phase = Phase.FRESH; private set
  var owner: String? = null; private set
  var reason: String? = null; private set
  private var sequence = 0L
  private var pending: Long? = null
  private var sent = 0L
  private var deadline = 0L
  @Synchronized fun admit(who: String, expectedEpoch: String, id: Long, operation: String, budgetMs: Long, absoluteDeadline: Long? = null) {
    check(phase != Phase.RETIRED) { "retired" }
    fun reject(message: String): Nothing { poison(message); error(message) }
    if (expectedEpoch != epoch || id != sequence + 1 || pending != null) reject("stale-epoch-sequence-or-one-flight")
    if (operation == "create") {
      if (phase != Phase.FRESH || owner != null) reject("one-attempt-per-process")
      owner = who; phase = Phase.CREATING
    } else {
      if (who != owner || phase != Phase.ACTIVE) reject("foreign-owner-or-inactive")
      if (operation == "close") phase = Phase.CLOSING
      else if (operation != "submit" && operation != "pump") reject("unknown-operation")
    }
    sequence = id; pending = id; sent = clock()
    deadline = absoluteDeadline ?: (sent + budgetMs)
    if(deadline <= sent || deadline > sent + budgetMs) reject("invalid-or-expired-deadline")
  }
  @Synchronized fun complete(who: String, expectedEpoch: String, id: Long, operation: String) {
    val now = clock()
    if (phase == Phase.RETIRED || who != owner || expectedEpoch != epoch || pending != id || now < sent || now >= deadline) {
      poison("late-clock-rollback-stale-completion"); error("late-clock-rollback-stale-completion")
    }
    pending = null
    if (operation == "create") phase = Phase.ACTIVE
    if (operation == "close") { phase = Phase.RETIRED; reason = "closed-awaiting-process-exit" }
  }
  @Synchronized fun isPending(id: Long): Boolean = pending == id
  @Synchronized fun overdue(): Boolean = pending != null && (clock() < sent || clock() >= deadline)
  @Synchronized fun poison(why: String) { phase = Phase.RETIRED; pending = null; if (reason == null) reason = why }
}
