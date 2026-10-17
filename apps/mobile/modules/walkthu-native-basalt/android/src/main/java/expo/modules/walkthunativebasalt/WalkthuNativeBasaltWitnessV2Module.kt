// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.os.SystemClock
import java.util.UUID
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class WalkthuNativeBasaltWitnessV2Module : Module() {
  private val lock = Any()
  private val leases = NativeLeaseGate<NativeBasaltClientV2>()
  // Retained even when a cancelled reservation is replaced: a new process still requires old exit proof.
  private var lastClient: NativeBasaltClientV2? = null
  private var initialization: OperationDeadline? = null
  private var destroyed = false
  private fun unavailable(reason: String): Map<String,Any?> = mapOf("status" to "unavailable","protocol" to OWNED_PROTOCOL,
    "reason" to reason,"nativeQualified" to false,"hardwareQualified" to false,"metricPose" to null)
  private fun context() = appContext.reactContext?.applicationContext
  private fun withdraw(reason: String, owner: String, processEpoch: String?) {
    val token = synchronized(lock) {
      val c = lastClient ?: return
      if(c.owner != owner) return
      leases.cancelClient(c) ?: return
    }
    try { sendEvent("onWithdrawal",mapOf("ownerLease" to token,"owner" to owner,"processEpoch" to processEpoch,
      "reason" to reason,"nativeQualified" to false,"metricPose" to null)) } catch(_: Exception) {}
  }
  private fun inspect(): Map<String,Any?> {
    val ctx = context() ?: return unavailable("android-context-unavailable")
    return try { mapOf("status" to "available","protocol" to OWNED_PROTOCOL,
      "artifact" to ExtractedElfV2.inspect(ctx).publicFields(),"runtimeChecked" to false,"nativeQualified" to false,
      "hardwareQualified" to false,"metricPose" to null) + NativeV2Contract.fields() }
    catch(_: Throwable) { unavailable("verified-extracted-native-artifact-unavailable") }
  }
  private fun reserve(): Map<String,Any?> = synchronized(lock) {
    if(destroyed) return unavailable("module-retired")
    val token = UUID.randomUUID().toString()
    if(!leases.reserve(token)) return unavailable("owner-busy")
    initialization = OperationDeadline(NativeWireV2.INIT_MS,SystemClock::elapsedRealtime)
    mapOf("status" to "reserved","protocol" to OWNED_PROTOCOL,"ownerLease" to token)
  }
  private fun call(token: String, kind: String, payload: String): Map<String,Any?> {
    val selected: NativeBasaltClientV2
    val init: OperationDeadline?
    if(kind == "create") {
      val previous = synchronized(lock) {
        if(destroyed || !leases.isReserved(token)) return unavailable("owner-not-reserved")
        lastClient
      }
      // Never hold module lock while taking a client lock: client callbacks can withdraw their lease.
      if(previous != null && !previous.canReplaceAfterExit()) {
        synchronized(lock) { leases.cancel(token) }
        return unavailable("previous-process-exit-not-proven")
      }
      synchronized(lock) {
        if(destroyed || lastClient !== previous || !leases.isReserved(token)) return unavailable("owner-reservation-cancelled")
        val ctx = context() ?: run { leases.cancel(token); return unavailable("android-context-unavailable") }
        init = initialization ?: run { leases.cancel(token); return unavailable("missing-init-deadline") }
        try { init.remaining() } catch(_: Exception) { leases.cancel(token); return unavailable("init-deadline") }
        selected = NativeBasaltClientV2(ctx,::withdraw)
        check(leases.beginCreate(token,selected)); lastClient = selected
      }
    } else synchronized(lock) {
      if(destroyed) return unavailable("module-retired")
      selected = leases.begin(token,kind == "close") ?: return unavailable("owner-not-active-or-one-flight")
      init = null
    }
    var finished = false
    try {
      if(kind == "create") selected.connect(init ?: error("missing-init-deadline"))
      val raw = selected.call(kind,payload)
      val admitted = synchronized(lock) {
        leases.finish(token,selected,kind == "create",kind == "close",raw["nativeFailed"] == false && !destroyed)
      }
      finished = true
      // Retired/close replies retain real destroy/death/exit evidence even though their callback withdrew the lease.
      if(!admitted && kind != "close" && raw["nativeFailed"] != true) {
        selected.poison("completion-after-owner-withdrawal")
        return unavailable("completion-after-owner-withdrawal")
      }
      return raw + mapOf("protocol" to OWNED_PROTOCOL,"ownerLease" to token)
    } catch(_: Throwable) {
      synchronized(lock) { leases.cancel(token) }
      selected.poison("module-operation-failed")
      return unavailable("native-service-rejected-failed-or-deadline")
    } finally {
      if(!finished) synchronized(lock) { leases.finish(token,selected,kind == "create",kind == "close",false) }
    }
  }
  private fun retire(token: String) {
    val exact = synchronized(lock) { leases.cancel(token) }
    exact?.poison("explicit-client-withdrawal")
  }
  private fun retireAll(reason: String) {
    val exact = synchronized(lock) { leases.cancelCurrent() }
    exact?.poison(reason)
  }
  override fun definition() = ModuleDefinition {
    Name("WalkthuNativeBasaltWitnessV2")
    Events("onWithdrawal")
    Function("protocol") { OWNED_PROTOCOL }
    Function("batchRuntimeContract") { NativeV2Contract.RUNTIME }
    Function("jniFacadeSha256") { NativeV2Contract.FACADE_SHA256 }
    Function("libraryBasename") { NativeV2Contract.LIBRARY }
    AsyncFunction("inspect") { inspect() }.runOnQueue(Queues.DEFAULT)
    Function("reserveOwner") { reserve() }
    AsyncFunction("createOwned") { token: String, payload: String -> call(token,"create",payload) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("submitOwned") { token: String, payload: String -> call(token,"submit",payload) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("pumpOwned") { token: String, payload: String -> call(token,"pump",payload) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("closeOwned") { token: String -> call(token,"close","{}") }.runOnQueue(Queues.DEFAULT)
    Function("withdrawOwned") { token: String -> retire(token) }
    OnActivityEntersBackground { retireAll("activity-backgrounded") }
    OnDestroy { synchronized(lock) { destroyed = true }; retireAll("module-destroyed") }
  }
  companion object { const val OWNED_PROTOCOL = "walkthu-native-basalt-owned-port/v2" }
}
