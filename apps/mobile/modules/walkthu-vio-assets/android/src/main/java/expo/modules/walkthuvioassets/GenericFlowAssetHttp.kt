package expo.modules.walkthuvioassets

import java.io.InputStream
import java.nio.charset.StandardCharsets

/** Fixed read-only route parser. No URL decoding, request body, cookies, traversal or sensor route. */
internal object GenericFlowAssetHttp {
  val mimes = linkedMapOf(
    "/native-worker.html" to "text/html; charset=utf-8",
    "/native-host.js" to "application/javascript",
    "/native-worker.js" to "application/javascript",
    "/frontend.wasm" to "application/wasm",
    "/backend.wasm" to "application/wasm",
    "/backend-host.js" to "application/javascript",
    "/config.json" to "application/json",
    "/THIRD-PARTY-NOTICES.txt" to "text/plain; charset=utf-8",
    "/LICENSES.txt" to "text/plain; charset=utf-8"
  )
  fun readPath(input: InputStream, port: Int): String? {
    val bytes = ArrayList<Byte>(512)
    var match = 0
    val pattern = intArrayOf(13,10,13,10)
    while (bytes.size < 4096) {
      val b = input.read()
      if (b < 0 || b > 127 || b == 0) return null
      bytes.add(b.toByte())
      match = if (b == pattern[match]) match + 1 else if (b == 13) 1 else 0
      if (match == 4) break
    }
    if (match != 4) return null
    val lines = String(bytes.toByteArray(),StandardCharsets.US_ASCII).dropLast(4).split("\r\n")
    val request = lines.first().split(' ')
    if (request.size != 3 || request[0] != "GET" || request[2] !in setOf("HTTP/1.0","HTTP/1.1") || !mimes.containsKey(request[1])) return null
    val headers = mutableMapOf<String,String>()
    for (line in lines.drop(1)) {
      val colon = line.indexOf(':')
      if (colon < 1) return null
      val name = line.substring(0,colon).lowercase(java.util.Locale.ROOT)
      if (!name.matches(Regex("[a-z0-9-]{1,64}")) || headers.containsKey(name)) return null
      val value = line.substring(colon+1).trim()
      if (value.any { it.code < 32 || it.code > 126 }) return null
      headers[name] = value
    }
    if (headers["host"] != "127.0.0.1:$port" || headers.containsKey("transfer-encoding") || headers.containsKey("range") || headers.containsKey("cookie") || headers.containsKey("authorization") || headers["content-length"]?.let { it != "0" } == true) return null
    if (headers["origin"]?.let { it != "http://127.0.0.1:$port" } == true) return null
    return request[1]
  }
}
