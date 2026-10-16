package expo.modules.walkthuvioassets

import android.content.res.AssetManager
import org.json.JSONObject
import java.io.Closeable
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** APK assets only, owned once after manifest+every-body verification; never accepts source events. */
internal class VioAssetServer private constructor(private val files: Map<String,ByteArray>, val manifestSha256: String) : Closeable {
  private val running = AtomicBoolean(true)
  private val current = AtomicReference<Socket?>(null)
  private val server = ServerSocket(0,4,InetAddress.getByName("127.0.0.1")).apply { soTimeout = 500 }
  private val watchdog = Executors.newSingleThreadScheduledExecutor { task -> Thread(task,"walkthu-vio-asset-deadline").apply { isDaemon=true } }
  private val thread = Thread({ serve() },"walkthu-vio-assets").apply { isDaemon=true }
  val origin: String = "http://127.0.0.1:${server.localPort}"
  init { thread.start() }
  private fun serve() {
    var requests = 0
    try {
      while (running.get() && requests < 256) {
        val socket = try { server.accept() } catch (_: SocketTimeoutException) { continue }
        requests++
        current.set(socket)
        val deadline = watchdog.schedule({ try { socket.close() } catch (_: Exception) {} },2,TimeUnit.SECONDS)
        try {
          socket.use { client ->
            client.soTimeout = 500
            val path = if (client.inetAddress.hostAddress == "127.0.0.1") AssetHttp.readPath(client.getInputStream(),server.localPort) else null
            val body = path?.let { files[it] }
            val status = if (body == null) "400 Bad Request" else "200 OK"
            val type = path?.let { AssetHttp.mimes[it] } ?: "text/plain; charset=utf-8"
            val headers = "HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: ${body?.size ?: 0}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: same-origin\r\n\r\n"
            val output = client.getOutputStream()
            output.write(headers.toByteArray(StandardCharsets.US_ASCII))
            if (body != null) output.write(body)
            output.flush()
          }
        } catch (_: Exception) { /* A failed local asset request owns no estimator/source state. */ }
        finally { deadline.cancel(false); current.compareAndSet(socket,null); try { socket.close() } catch (_: Exception) {} }
      }
    } catch (_: Exception) { /* close() interrupts accept/read/write; no restart or hidden server. */ }
    finally { close() }
  }
  override fun close() {
    running.set(false)
    try { server.close() } catch (_: Exception) {}
    try { current.getAndSet(null)?.close() } catch (_: Exception) {}
    watchdog.shutdownNow()
    if (Thread.currentThread() !== thread) thread.interrupt()
  }
  fun stopAndObserve(): Boolean { val deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(1);close();if(Thread.currentThread() !== thread)thread.join(1000);val remaining=deadline-System.nanoTime();if(remaining>0)watchdog.awaitTermination(remaining,TimeUnit.NANOSECONDS);return !thread.isAlive && watchdog.isTerminated }
  fun algorithmConfigText(): String = String(files.getValue("/config.json"),StandardCharsets.UTF_8)
  fun isRunning(): Boolean = running.get() && !server.isClosed && thread.isAlive
  companion object {
    private const val PREFIX = "walkthu-vio-assets/"
    private val shaPattern = Regex("[0-9a-f]{64}")
    private val caps = mapOf("/native-worker.html" to 16384,"/native-host.js" to 1048576,"/native-worker.js" to 1048576,"/reactor.wasm" to 4388298,"/config.json" to 2403,"/THIRD-PARTY-NOTICES.txt" to 262144,"/LICENSES.txt" to 2097152)
    private fun sha(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    fun create(assets: AssetManager, expectedManifestSha: String): VioAssetServer {
      require(expectedManifestSha.matches(shaPattern)) { "asset-manifest-not-packaged-at-build" }
      val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
      fun read(name: String, cap: Int): ByteArray = assets.open(PREFIX+name,AssetManager.ACCESS_STREAMING).use { input ->
        val output = java.io.ByteArrayOutputStream(minOf(cap,8192)); val buffer = ByteArray(8192)
        while (true) { require(System.nanoTime()<deadline) { "asset-verification-deadline" };val n=input.read(buffer);if(n<0)break;require(output.size()+n<=cap){"asset-byte-cap"};output.write(buffer,0,n) };output.toByteArray()
      }
      val manifestBytes=read("manifest.json",65536)
      require(sha(manifestBytes)==expectedManifestSha){"asset-manifest-hash"}
      val manifest=JSONObject(String(manifestBytes,StandardCharsets.UTF_8))
      require(manifest.length()==2 && manifest.getString("protocol")=="walkthu-vio-assets/v1"){"asset-manifest-protocol"}
      val entries=manifest.getJSONObject("files")
      require(entries.length()==caps.size && entries.keys().asSequence().toSet()==caps.keys.map{it.drop(1)}.toSet()){"exact-asset-whitelist"}
      val verified=linkedMapOf<String,ByteArray>();var total=0
      for ((path,cap) in caps) {
        val entry=entries.getJSONObject(path.drop(1))
        require(entry.length()==3 && entry.getString("mime")==AssetHttp.mimes[path]){"asset-entry-shape"}
        val length=entry.get("bytes");require(length is Int || length is Long){"exact-integer-asset-length"}
        val size=(length as Number).toLong();require(size in 1..cap.toLong()){"asset-size-domain"}
        val digest=entry.getString("sha256");require(digest.matches(shaPattern)){"asset-digest-format"}
        val bytes=read(path.drop(1),cap);require(bytes.size.toLong()==size && sha(bytes)==digest){"asset-content-mismatch"}
        if(path=="/reactor.wasm")require(bytes.size==4388298 && digest=="07f3c7e6449bab73b6a11cd227564fe7cb3aadf5f0824a495950160d6ac08f1d"){"unchanged-reactor-required"}
        if(path=="/config.json")require(bytes.size==2403 && digest=="3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d"){"unchanged-algorithm-config-required"}
        total+=bytes.size;require(total<=16*1024*1024){"asset-aggregate-cap"};verified[path]=bytes
      }
      require(System.nanoTime()<deadline){"asset-verification-deadline"}
      return VioAssetServer(verified,expectedManifestSha)
    }
  }
}
