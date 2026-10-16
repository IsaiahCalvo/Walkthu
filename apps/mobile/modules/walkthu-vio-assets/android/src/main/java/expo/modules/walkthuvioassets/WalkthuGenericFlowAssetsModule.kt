package expo.modules.walkthuvioassets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class WalkthuGenericFlowAssetsModule : Module() {
  private val operation = Any()
  private val publication = Any()
  private var server: GenericFlowAssetServer? = null
  private var owner: String? = null
  private var destroyed = false
  private fun reply(status: String, reason: String, requestedOwner: String, selected: GenericFlowAssetServer? = null): Map<String,Any?> = mapOf(
    "status" to status,"reason" to reason,"owner" to requestedOwner,
    "origin" to if(status=="available")selected?.origin else null,
    "manifestSha256" to if(status=="available")selected?.manifestSha256 else null,
    "algorithmConfigText" to if(status=="available")selected?.algorithmConfigText() else null,
    "assetsVerified" to (status=="available"),"nativeQualified" to false,"metricPose" to null,
    "runtimeProtocol" to "walkthu-generic-original-flow-native-worker-assets/v1",
    "frontendSha256" to if(status=="available")"fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9" else null,
    "backendSha256" to if(status=="available")"321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516" else null,
    "backendHostSha256" to if(status=="available")"dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8" else null,
    "softwareQualificationReceiptSha256" to if(status=="available")"594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3" else null,
    "numericalParity" to "failed","geometricVerification" to null)
  private fun inspectAssets(): Map<String,Any?> = synchronized(operation) {
    if(synchronized(publication){destroyed})return@synchronized reply("unavailable","asset-module-destroyed","inspect-only")
    val context=appContext.reactContext ?: return@synchronized reply("unavailable","android-context-unavailable","inspect-only")
    try {
      val verified=GenericFlowAssetServer.verify(context.assets,BuildConfig.WALKTHU_GENERIC_FLOW_ASSET_MANIFEST_SHA256)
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
      val created=GenericFlowAssetServer.create(context.assets,BuildConfig.WALKTHU_GENERIC_FLOW_ASSET_MANIFEST_SHA256)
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
    Name("WalkthuGenericFlowAssets")
    AsyncFunction("inspect") { inspectAssets() }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("start") { requestedOwner: String -> start(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("stop") { requestedOwner: String -> stop(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    OnDestroy {
      val previous=synchronized(publication){destroyed=true;val current=server;server=null;owner=null;current}
      previous?.close()
    }
  }
}
