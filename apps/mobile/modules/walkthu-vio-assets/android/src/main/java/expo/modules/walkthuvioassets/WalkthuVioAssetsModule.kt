package expo.modules.walkthuvioassets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class WalkthuVioAssetsModule : Module() {
  private val operation = Any()
  private val publication = Any()
  private var server: VioAssetServer? = null
  private var owner: String? = null
  private var destroyed = false
  private fun reply(status: String, reason: String, requestedOwner: String, selected: VioAssetServer? = null): Map<String,Any?> = mapOf(
    "status" to status,"reason" to reason,"owner" to requestedOwner,
    "origin" to if(status=="available")selected?.origin else null,
    "manifestSha256" to if(status=="available")selected?.manifestSha256 else null,
    "algorithmConfigText" to if(status=="available")selected?.algorithmConfigText() else null,
    "assetsVerified" to (status=="available"),"nativeQualified" to false,"metricPose" to null)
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
      val created=VioAssetServer.create(context.assets,BuildConfig.WALKTHU_VIO_ASSET_MANIFEST_SHA256)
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
    Name("WalkthuVioAssets")
    AsyncFunction("start") { requestedOwner: String -> start(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    AsyncFunction("stop") { requestedOwner: String -> stop(requestedOwner) }.runOnQueue(Queues.DEFAULT)
    OnDestroy {
      val previous=synchronized(publication){destroyed=true;val current=server;server=null;owner=null;current}
      previous?.close()
    }
  }
}
