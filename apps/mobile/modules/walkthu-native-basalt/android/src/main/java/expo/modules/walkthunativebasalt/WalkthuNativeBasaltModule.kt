// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class WalkthuNativeBasaltModule : Module() {
  private val lock = Any()
  private var client: NativeBasaltClient? = null
  private var destroyed = false
  private var active = false
  private var operation = false
  private var generation = 0L
  private fun unavailable(reason: String): Map<String,Any?> = mapOf("status" to "unavailable","protocol" to NativeWire.PROTOCOL,
    "reason" to reason,"nativeQualified" to false,"hardwareQualified" to false,"metricPose" to null)
  private fun context() = appContext.reactContext?.applicationContext
  private fun withdraw(reason: String, owner: String, processEpoch: String?) {
    synchronized(lock) { if(client?.owner != owner) return; active = false; generation++ }
    try { sendEvent("onWithdrawal",mapOf("owner" to owner,"processEpoch" to processEpoch,"reason" to reason,"nativeQualified" to false,"metricPose" to null)) } catch(_: Exception) {}
  }
  private fun inspect(): Map<String,Any?> {
    val ctx = context() ?: return unavailable("android-context-unavailable")
    return try { mapOf("status" to "available","protocol" to NativeWire.PROTOCOL,
      "artifact" to ExtractedElf.inspect(ctx).publicFields(),"runtimeChecked" to false,"nativeQualified" to false,
      "hardwareQualified" to false,"metricPose" to null) }
    catch(_: Throwable) { unavailable("verified-extracted-native-artifact-unavailable") }
  }
  private fun call(kind: String, payload: String): Map<String,Any?> {
    val previous = synchronized(lock) { client }
    // Re-entry is allowed only through a freshly bound process AFTER independently observed old PID exit.
    if(kind == "create" && previous != null && !previous.canReplaceAfterExit()) return unavailable("previous-process-exit-not-proven")
    val selected: NativeBasaltClient
    val admittedGeneration: Long
    synchronized(lock) {
      if(destroyed || operation || client !== previous) return unavailable("module-retired-or-one-flight")
      if(kind == "create") {
        val ctx = context() ?: return unavailable("android-context-unavailable")
        selected = NativeBasaltClient(ctx,::withdraw); client = selected
      } else selected = client ?: return unavailable("no-owned-service")
      if(kind != "create" && !active) return unavailable("owner-not-active")
      operation = true; admittedGeneration = generation
    }
    return try {
      if(kind == "create") selected.connect()
      val result = selected.call(kind,payload)
      synchronized(lock) {
        if(kind != "close" && result["nativeFailed"] == false && (destroyed || generation != admittedGeneration || client !== selected))
          return unavailable("completion-after-owner-withdrawal")
        active = kind != "close" && result["nativeFailed"] == false && !destroyed && generation == admittedGeneration
      }
      result
    } catch(_: Throwable) {
      selected.poison("module-operation-failed")
      unavailable("native-service-rejected-failed-or-deadline")
    } finally { synchronized(lock) { operation = false } }
  }
  private fun retire(reason: String) {
    val owned = synchronized(lock) { active = false; generation++; client }
    owned?.poison(reason)
  }
  override fun definition() = ModuleDefinition {
    Name("WalkthuNativeBasalt")
    Events("onWithdrawal")
    Function("protocol") { NativeWire.PROTOCOL }
    AsyncFunction("inspect") { inspect() }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("create") { payload: String -> call("create",payload) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("submit") { payload: String -> call("submit",payload) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("pump") { payload: String -> call("pump",payload) }.runOnQueue(Queues.DEFAULT)
    Function("withdraw") { retire("explicit-client-withdrawal") }
    AsyncFunction("close") { call("close","{}") }.runOnQueue(Queues.DEFAULT)
    // Background means withdrawal, not an implicit pause/resume or native reset.
    OnActivityEntersBackground { retire("activity-backgrounded") }
    OnDestroy { synchronized(lock) { destroyed = true }; retire("module-destroyed") }
  }
}
