package expo.modules.walkthuvioassets
import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets
fun main(){
 var checks=0
 fun read(text:String)=OriginalFlowAssetHttp.readPath(ByteArrayInputStream(text.toByteArray(StandardCharsets.UTF_8)),1234)
 for(path in OriginalFlowAssetHttp.mimes.keys){check(read("GET $path HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n")==path);checks++}
 val bad=listOf(
 "POST /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /../frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /frontend.wasm?query=1 HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /%2e%2e/frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: external.invalid\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nAuthorization: token\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nCookie: cookie\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nContent-Length: 1\r\n\r\nx",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nTransfer-Encoding: chunked\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nRange: bytes=0-1\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nOrigin: https://external.invalid\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nX-Oversized: "+"a".repeat(4096)+"\r\n\r\n",
 "GET /frontend.wasm HTTP/2\r\nHost: 127.0.0.1:1234\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nX-Null: \u0000\r\n\r\n",
 "GET /frontend.wasm HTTP/1.1\r\nHost: 127.0.0.1:1234\r\nX-Non-Ascii: é\r\n\r\n"
 )
 for(text in bad){check(read(text)==null);checks++}
 check(checks==24);println("{\"status\":\"passed\",\"checks\":24,\"nativeQualified\":false}")
}
