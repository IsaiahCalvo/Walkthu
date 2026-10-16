package expo.modules.walkthuvioassets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class WalkthuOriginalFlowAssetsModule : Module() {
  private val operation = Any()
  private val publication = Any()
  private var server: OriginalFlowAssetServer? = null
  private var owner: String? = null
  private var destroyed = false
  private fun reply(status: String, reason: String, requestedOwner: String, selected: OriginalFlowAssetServer? = null): Map<String,Any?> = mapOf(
    "status" to status,"reason" to reason,"owner" to requestedOwner,
    "origin" to if(status=="available")selected?.origin else null,
    "manifestSha256" to if(status=="available")selected?.manifestSha256 else null,
    "algorithmConfigText" to if(status=="available")selected?.algorithmConfigText() else null,
    "assetsVerified" to (status=="available"),"nativeQualified" to false,"metricPose" to null,
    "runtimeProtocol" to "walkthu-original-flow-native-worker-assets/v1",
    "frontendSha256" to if(status=="available")"fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9" else null,
    "backendSha256" to if(status=="available")"659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701" else null,
    "numericalParity" to "failed","geometricVerification" to null)
  private fun inspectAssets(): Map<String,Any?> = synchronized(operation) {
    if(synchronized(publication){destroyed})return@synchronized reply("unavailable","asset-module-destroyed","inspect-only")
    val context=appContext.reactContext ?: return@synchronized reply("unavailable","android-context-unavailable","inspect-only")
    try {
      val verified=OriginalFlowAssetServer.verify(context.assets,BuildConfig.WALKTHU_ORIGINAL_FLOW_ASSET_MANIFEST_SHA256)
      synchronized(publication) {
        if(destroyed)reply("unavailable","asset-module-destroyed","inspect-only")
        else reply("available","verified-new-original-flow-assets-no-socket","inspect-only").toMutableMap().apply { put("manifestSha256",verified.manifestSha256) }
      }
    }catch(e: Exception){reply("unavailable",e.message?.take(128)?:"original-flow-assets-unavailable","inspect-only")}
  }
  private fun start(requestedOwner: String): Map<String,Any?> = synchronized(operation) lease@{
    require(requestedOwner.length in 1..128 && requestedOwner.all{it.code in 33..126}){"asset-owner-id"}
    val previous=synchronized(publication) {
      if(destroyed)return@lease reply("unavailable","asset-module-destroyed",requestedOwner)
      if(owner!=null && owner!=requestedOwner)return@lease reply("unavailable","asset-server-owned-by-another-context",requestedOwner)
      val current=server
      if(current?.isRunning()==true)return@lease reply("available","verified-packaged-assets-loopback-only",requestedOwner,current)
      server=null;owner=null;current
    }
    previous?.close()
    val context=appContext.reactContext ?: return@lease reply("unavailable","android-context-unavailable",requestedOwner)
    try {
      // Hash outside publication lock: OnDestroy never waits for an IO/hash pass on the UI thread.
      val created=OriginalFlowAssetServer.create(context.assets,BuildConfig.WALKTHU_ORIGINAL_FLOW_ASSET_MANIFEST_SHA256)
      synchronized(publication) {
        if(destroyed){created.close();reply("unavailable","asset-module-destroyed",requestedOwner)}
        else{server=created;owner=requestedOwner;reply("available","verified-packaged-assets-loopback-only",requestedOwner,created)}
      }
    }catch(e: Exception){reply("unavailable",e.message?.take(128)?:"packaged-assets-unavailable",requestedOwner)}
  }
  private fun stop(requestedOwner: String): Map<String,Any?> = synchronized(operation) stopping@{
    val previous=synchronized(publication) {
      if(owner!=requestedOwner)return@stopping mapOf("stopped" to false,"reason" to "asset-owner-mismatch")
      val current=server;server=null;owner=null;current
    }
    mapOf("stopped" to (previous?.stopAndObserve() ?: true),"reason" to "owner-retired","nativeQualified" to false)
  }
  override fun definition() = ModuleDefinition {
    Name("WalkthuOriginalFlowAssets")
    AsyncFunction("inspect") { inspectAssets() }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("start") { requestedOwner: String -> start(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("stop") { requestedOwner: String -> stop(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    OnDestroy {
      val previous=synchronized(publication){destroyed=true;val current=server;server=null;owner=null;current}
      previous?.close()
    }
  }
}
