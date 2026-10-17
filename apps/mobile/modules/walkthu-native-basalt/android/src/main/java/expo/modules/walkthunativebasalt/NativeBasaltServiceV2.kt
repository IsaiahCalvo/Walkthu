// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.app.Application
import android.app.Service
import android.content.Intent
import android.os.*
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Native assertions can kill this process without killing the React/capture process. */
class NativeBasaltServiceV2 : Service() {
  companion object { private val attempted = AtomicBoolean(false) }
  private val main = Handler(Looper.getMainLooper())
  private val actor = Executors.newSingleThreadExecutor { Thread(it,"walkthu-vio-witness-v2-native-actor") }
  private val epoch = UUID.randomUUID().toString()
  private val gate = OwnerGate(epoch,SystemClock::elapsedRealtime)
  private var dedicated = false
  private var connectedOwner: String? = null
  @Volatile private var retiring = false
  private val calls by lazy { NativeCallsV2(applicationContext) }
  private val endpoint by lazy { Messenger(Handler(Looper.getMainLooper()) { message -> receive(message); true }) }
  override fun onCreate() {
    super.onCreate()
    dedicated = Build.VERSION.SDK_INT >= 28 && Application.getProcessName() == packageName + ":walkthu_vio_witness_v2"
    if(!dedicated) gate.poison("dedicated-process-unavailable")
  }
  override fun onBind(intent: Intent): IBinder? = if(dedicated && !retiring) endpoint.binder else null
  override fun onUnbind(intent: Intent): Boolean { retire("client-unbound"); return false }
  override fun onTaskRemoved(rootIntent: Intent?) { retire("task-removed") }
  override fun onDestroy() { retire("service-destroyed"); super.onDestroy() }
  private fun send(peer: Messenger, what: Int, data: Bundle) { peer.send(Message.obtain(null,what).also { it.data = data }) }
  private fun header(owner: String, id: Long) = Bundle().apply {
    putString("protocol",NativeWireV2.PROTOCOL); putString("owner",owner); putString("epoch",epoch); putLong("id",id)
  }
  private fun receive(message: Message) {
    // non-exported manifest plus actual Binder sending UID, never caller-supplied UID.
    if(message.sendingUid != Process.myUid() || !dedicated || retiring) {
      (message.data.getParcelable("pipe") as? ParcelFileDescriptor)?.close(); retire("foreign-or-retired-binder"); return
    }
    val peer = message.replyTo ?: run { retire("missing-reply-port"); return }
    val b = message.data
    val owner = b.getString("owner") ?: ""
    val id = b.getLong("id",-1)
    try {
      require(b.getString("protocol") == NativeWireV2.PROTOCOL); NativeWireV2.label(owner)
      when(message.what) {
        NativeWireV2.HELLO -> {
          require(gate.phase == OwnerGate.Phase.FRESH && id == 0L && connectedOwner == null)
          connectedOwner = owner
          send(peer,NativeWireV2.READY,header(owner,id).apply {
            putInt("pid",Process.myPid()); putString("startTicks",ProcessEvidence.read(Process.myPid()))
            for((key,value) in NativeV2Contract.fields()) putString(key,value)
          })
        }
        NativeWireV2.RETIRE -> {
          require(gate.owner == null || gate.owner == owner); require(b.getString("epoch") == epoch)
          retire("client-withdrawal")
        }
        NativeWireV2.CALL -> {
          require(connectedOwner == owner) { "foreign-bound-owner" }
          val input = NativeWireV2.descriptor(b)
          try {
            val operation = b.getString("operation") ?: error("missing-operation")
            if(operation == "create") require(attempted.compareAndSet(false,true)) { "one-attempt-per-process" }
            gate.admit(owner,b.getString("epoch") ?: "",id,operation,if(operation == "create") NativeWireV2.INIT_MS else NativeWireV2.RPC_MS,b.getLong("deadlineElapsedRealtimeMs",0))
            // Receipt only: no pixels/IMU have reached native and no backend watermark is asserted.
            send(peer,NativeWireV2.ACK,header(owner,id))
            main.postDelayed(object : Runnable { override fun run() {
              if(gate.overdue()) retire("operation-deadline")
              else if(!retiring && gate.isPending(id)) main.postDelayed(this,10)
            } },10)
            actor.execute { execute(peer,owner,id,operation,input) }
          } catch(e: Exception) { input.close(); throw e }
        }
        else -> error("unknown-binder-command")
      }
    } catch(e: Exception) {
      try { send(peer,NativeWireV2.FAILED,header(owner,id).apply { putString("reason",e.message?.take(128) ?: "service-rejected") }) } catch(_: Exception) {}
      retire("service-rejected")
    }
  }
  private fun execute(peer: Messenger, owner: String, id: Long, operation: String, input: ParcelFileDescriptor) {
    try {
      val request = NativeWireV2.read(input,NativeWireV2.MAX_REQUEST)
      // Arrival watchdog also covers bounded pipe read, hashing, loading, native execution and delivery.
      check(!retiring && !gate.overdue()) { "retired-before-native" }
      var nativeFailure = false
      val reply = try { calls.execute(operation,request) } catch(e: NativeReplyFailureV2) { nativeFailure = true; e.raw }
      require(reply.size in 1..NativeWireV2.MAX_REPLY)
      val pipe = ParcelFileDescriptor.createPipe()
      try {
        send(peer,NativeWireV2.BODY,header(owner,id).apply {
          putString("sourceProvenanceUtf8",calls.sourceProvenanceUtf8); putBoolean("nativeFailed",nativeFailure); putParcelable("pipe",pipe[0]); putInt("bytes",reply.size); putString("sha256",NativeWireV2.sha(reply))
        })
        pipe[0].close()
        ParcelFileDescriptor.AutoCloseOutputStream(pipe[1]).use { it.write(reply) }
      } finally { try { pipe[0].close() } catch(_: Exception) {}; try { pipe[1].close() } catch(_: Exception) {} }
      check(!gate.overdue()) { "delivery-deadline" }
      if(nativeFailure) gate.poison("native-failed-response") else gate.complete(owner,epoch,id,operation)
      send(peer,NativeWireV2.DONE,header(owner,id).apply { putBoolean("nativeFailed",nativeFailure) })
      if(nativeFailure || operation == "close") main.post { retire(if(nativeFailure) "native-failed-response" else "native-destroyed") }
    } catch(e: Throwable) {
      // Link/loader errors are unavailable; no native close/reset is attempted after a failed call.
      try { send(peer,NativeWireV2.FAILED,header(owner,id).apply { putString("reason",e.message?.take(128) ?: "native-call-unavailable") }) } catch(_: Exception) {}
      main.post { retire("native-call-or-delivery-failed") }
    }
  }
  @Synchronized private fun retire(reason: String) {
    if(retiring) return
    retiring = true; gate.poison(reason)
    actor.shutdownNow() // interruption is not claimed to cancel native code.
    if(dedicated) {
      // Only this exact private process; never a PID supplied through Binder/JS.
      main.postDelayed({ Process.killProcess(Process.myPid()) },25)
      stopSelf()
    }
  }
}
