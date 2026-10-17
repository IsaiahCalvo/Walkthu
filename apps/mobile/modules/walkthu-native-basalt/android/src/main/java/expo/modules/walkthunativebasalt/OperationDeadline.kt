// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** One budget can span binding and native delivery; waiting never restarts it. */
internal class OperationDeadline(budgetMs: Long, private val clock: () -> Long) {
  val started = clock()
  val deadline = started + budgetMs
  private var observed = started
  init { require(budgetMs in 1..5000 && deadline >= started) }
  @Synchronized fun remaining(): Long {
    val now = clock()
    check(now >= observed && now < deadline) { "deadline-or-clock-rollback" }
    observed = now
    return deadline-now
  }
}
