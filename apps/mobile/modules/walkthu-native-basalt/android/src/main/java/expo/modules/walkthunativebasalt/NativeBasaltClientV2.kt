// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.content.*
import android.os.*
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Application-process Binder owner. Never loads JNI or performs native math. */
internal class NativeBasaltClientV2(private val context: Context, private val withdraw: (String, String, String?) -> Unit) {
  val owner = UUID.randomUUID().toString()
  private val hello = CompletableFuture<Unit>()
  private val death = CompletableFuture<Unit>()
  private val io = Executors.newFixedThreadPool(2) { Thread(it,"walkthu-vio-witness-v2-pipe-client") }
  private val main = Handler(Looper.getMainLooper())
  private var peer: Messenger? = null
  private var binder: IBinder? = null
  private var bound = false
  private var retired = false
  private var peerDead = false
  private var epoch: String? = null
  private var sequence = 0L
  private var servicePid = -1
  private var serviceStartTicks: String? = null
  private var initialization: OperationDeadline? = null
  private data class Pending(val id: Long, val operation: String, val budget: OperationDeadline,
    val requestHash: String, val result: CompletableFuture<Map<String,Any?>> = CompletableFuture(),
    var acknowledged: Boolean = false, var reply: ByteArray? = null, var bodySeen: Boolean = false,
    var done: Boolean = false, var nativeFailed: Boolean = false, var sourceProvenance: String? = null)
  private var pending: Pending? = null
  private val deathRecipient = IBinder.DeathRecipient { observeDeath("binder-death") }
  private val callback = Messenger(Handler(Looper.getMainLooper()) { message -> receive(message); true })
  private val connection = object : ServiceConnection {
    override fun onServiceConnected(name: ComponentName, service: IBinder) {
      synchronized(this@NativeBasaltClientV2) {
        if(retired) { releaseBinding(); return }
        binder = service
        try {
          service.linkToDeath(deathRecipient,0); peer = Messenger(service)
          peer!!.send(Message.obtain(null,NativeWireV2.HELLO).also { it.replyTo = callback; it.data = header(0) })
        } catch(_: Exception) { poison("bind-or-hello-failed") }
      }
    }
    override fun onServiceDisconnected(name: ComponentName) { observeDeath("service-disconnected") }
    override fun onBindingDied(name: ComponentName) { observeDeath("binding-died") }
    override fun onNullBinding(name: ComponentName) { poison("dedicated-service-unavailable") }
  }
  private fun header(id: Long) = Bundle().apply {
    putString("protocol",NativeWireV2.PROTOCOL); putString("owner",owner); putString("epoch",epoch); putLong("id",id)
  }
  fun connect(budget: OperationDeadline) {
    check(Looper.myLooper() != Looper.getMainLooper()) { "blocking-client-off-main-only" }
    synchronized(this) {
      check(!retired && !bound && initialization == null)
      budget.remaining()
      initialization = budget
      bound = context.bindService(Intent(context,NativeBasaltServiceV2::class.java),connection,Context.BIND_AUTO_CREATE)
      if(!bound) poison("bind-unavailable")
    }
    try {
      val budget = initialization ?: error("missing-init-deadline")
      hello.get(budget.remaining(),TimeUnit.MILLISECONDS)
      budget.remaining() // A completed future observed late must not reopen the budget.
    } catch(e: Exception) { poison("bind-deadline-or-unavailable"); throw e }
  }
  fun call(operation: String, payload: String): Map<String,Any?> {
    check(Looper.myLooper() != Looper.getMainLooper()) { "blocking-client-off-main-only" }
    require(operation in setOf("create","submit","pump","close"))
    val budget = if(operation == "create") initialization ?: error("missing-init-deadline") else OperationDeadline(NativeWireV2.RPC_MS,SystemClock::elapsedRealtime)
    budget.remaining()
    val bytes = payload.toByteArray(Charsets.UTF_8)
    require(bytes.size in 1..NativeWireV2.MAX_REQUEST)
    val request: Pending
    val pipes = ParcelFileDescriptor.createPipe()
    try {
      synchronized(this) {
        check(!retired && !peerDead && pending == null && hello.isDone && !hello.isCompletedExceptionally)
        budget.remaining()
        request = Pending(++sequence,operation,budget,NativeWireV2.sha(bytes)); pending = request
        peer!!.send(Message.obtain(null,NativeWireV2.CALL).also {
          it.replyTo = callback; it.data = header(request.id).apply { putString("operation",operation); putLong("deadlineElapsedRealtimeMs",budget.deadline); putParcelable("pipe",pipes[0]) }
        })
        pipes[0].close()
      }
      io.execute {
        try { ParcelFileDescriptor.AutoCloseOutputStream(pipes[1]).use { it.write(bytes) } }
        catch(_: Exception) { poison("input-pipe-failed") }
      }
      val result = request.result.get(request.budget.remaining(),TimeUnit.MILLISECONDS)
      request.budget.remaining() // Includes scheduler delay between completion and observing get().
      if(operation == "close" || result["nativeFailed"] == true) {
        // Actual Binder death, separately bounded, is not inferred from native destroy or unbind.
        val exitBudget = OperationDeadline(NativeWireV2.EXIT_MS,SystemClock::elapsedRealtime)
        val evidence = observeLifecycleExit(exitBudget,
          { remaining -> death.get(remaining,TimeUnit.MILLISECONDS); true },
          { ProcessEvidence.oldProcessAbsent(servicePid,serviceStartTicks ?: error("missing-start-tick")) },
          Thread::sleep)
        val completion = result + mapOf("binderDeathObserved" to evidence.binderDeathObserved,
          "processExitObserved" to evidence.processExitObserved,"processExitEvidence" to evidence.reason,
          "disposed" to (operation == "close" && result["nativeFailed"] == false && evidence.processExitObserved))
        return try { exitBudget.remaining(); completion }
        catch(_: IllegalStateException) { completion + mapOf("disposed" to false,"processExitObserved" to false,
          "processExitEvidence" to "unknown-late-or-clock-rollback") }
      }
      return result
    } catch(e: Exception) {
      try { pipes[0].close() } catch(_: Exception) {}; try { pipes[1].close() } catch(_: Exception) {}
      poison("request-failed-or-deadline")
      throw e
    } finally { if(operation == "close" || isRetired()) releaseBinding() }
  }
  @Synchronized private fun receive(message: Message) {
    val b = message.data
    try {
      require(message.sendingUid == Process.myUid() && b.getString("protocol") == NativeWireV2.PROTOCOL && b.getString("owner") == owner)
      if(retired) { (b.getParcelable("pipe") as? ParcelFileDescriptor)?.close(); return }
      if(message.what == NativeWireV2.READY) {
        initialization?.remaining() ?: error("missing-init-deadline")
        NativeV2Contract.requireIdentity(b.getString("batchRuntimeContract"),b.getString("jniFacadeSha256"),b.getString("libraryBasename"))
        require(epoch == null && b.getLong("id",-1) == 0L && b.getInt("pid") != Process.myPid())
        servicePid = b.getInt("pid"); serviceStartTicks = NativeWireV2.label(b.getString("startTicks") ?: error("missing-start-tick"))
        require(ProcessEvidence.read(servicePid) == serviceStartTicks) { "service-process-witness-mismatch" }
        epoch = NativeWireV2.label(b.getString("epoch") ?: error("missing-epoch"))
        initialization!!.remaining(); hello.complete(Unit); return
      }
      require(b.getString("epoch") == epoch)
      val p = pending ?: error("unsolicited-response")
      require(b.getLong("id",-1) == p.id) { "stale-request-id" }; p.budget.remaining()
      when(message.what) {
        NativeWireV2.ACK -> { require(!p.acknowledged); p.acknowledged = true }
        NativeWireV2.BODY -> {
          require(p.acknowledged && !p.bodySeen); p.bodySeen = true; p.nativeFailed = b.getBoolean("nativeFailed")
          p.sourceProvenance = b.getString("sourceProvenanceUtf8")?.also { require(it.toByteArray(Charsets.UTF_8).size <= 16384) }
          val input = NativeWireV2.descriptor(b)
          val count = b.getInt("bytes"); val hash = b.getString("sha256")
          require(count in 1..NativeWireV2.MAX_REPLY)
          io.execute {
            try {
              val raw = NativeWireV2.read(input,NativeWireV2.MAX_REPLY)
              require(raw.size == count && NativeWireV2.sha(raw) == hash)
              synchronized(this) { require(pending === p && !retired); p.reply = raw; complete(p) }
            } catch(_: Exception) { poison("reply-pipe-or-identity-failed") }
          }
        }
        NativeWireV2.DONE -> { require(p.bodySeen && !p.done); p.done = true; p.nativeFailed = b.getBoolean("nativeFailed"); complete(p) }
        NativeWireV2.FAILED -> { poison("service-rejected-or-native-unavailable") }
        else -> error("unknown-service-response")
      }
    } catch(_: Exception) {
      try { (b.getParcelable("pipe") as? ParcelFileDescriptor)?.close() } catch(_: Exception) {}
      poison("invalid-or-stale-service-response")
    }
  }
  private fun complete(p: Pending) {
    val raw = p.reply ?: return
    if(!p.done) return
    p.budget.remaining()
    pending = null
    p.result.complete(mapOf("status" to if(p.nativeFailed) "retired" else "completed",
      "protocol" to NativeWireV2.PROTOCOL,"owner" to owner,"processEpoch" to epoch,"requestId" to p.id.toString(),
      "receiptAcknowledged" to p.acknowledged,"requestSha256" to p.requestHash,
      "sourceProvenanceUtf8" to p.sourceProvenance,"nativeReplyUtf8" to NativeWireV2.text(raw),"nativeReplySha256" to NativeWireV2.sha(raw),
      "nativeFailed" to p.nativeFailed,"binderDeathObserved" to false,"processExitObserved" to false,"disposed" to false,
      "nativeQualified" to false,"hardwareQualified" to false))
    if(p.nativeFailed || p.operation == "close") { retired = true; withdraw(if(p.nativeFailed) "native-failed-response" else "closing",owner,epoch) }
  }
  @Synchronized private fun observeDeath(reason: String) {
    death.complete(Unit)
    peerDead = true
    val draining = pending?.let { it.operation == "close" || (it.bodySeen && it.nativeFailed) } == true
    if(!retired && !draining) poison(reason)
    releaseBinding()
  }
  @Synchronized fun poison(reason: String) {
    if(!retired) {
      retired = true; withdraw(reason,owner,epoch)
      hello.completeExceptionally(IllegalStateException(reason))
      pending?.result?.completeExceptionally(IllegalStateException(reason)); pending = null
      try { peer?.send(Message.obtain(null,NativeWireV2.RETIRE).also { it.replyTo = callback; it.data = header(sequence) }) } catch(_: Exception) {}
    }
    releaseBinding()
  }
  @Synchronized fun canReplaceAfterExit(): Boolean = retired && pending == null && death.isDone &&
    serviceStartTicks?.let { ProcessEvidence.oldProcessAbsent(servicePid,it) == true } == true
  @Synchronized private fun isRetired() = retired
  @Synchronized private fun releaseBinding() {
    if(bound) { bound = false; try { context.unbindService(connection) } catch(_: Exception) {} }
    // Keep death recipient linked after unbind: unbinding alone is never an exit witness.
    if(death.isDone && pending == null) { try { binder?.unlinkToDeath(deathRecipient,0) } catch(_: Exception) {}; io.shutdownNow() }
  }
}
