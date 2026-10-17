// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

/** Independent from the RN owner protocol and from the unchanged model declaration. */
internal object NativeV2Contract {
  const val RUNTIME = "walkthu-native-jni-batch/v2"
  const val FACADE_SHA256 = "e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b"
  const val LIBRARY = "libwalkthu_basalt_batch_v2.so"
  fun fields(): Map<String,String> = mapOf("batchRuntimeContract" to RUNTIME,
    "jniFacadeSha256" to FACADE_SHA256,"libraryBasename" to LIBRARY)
  fun requireIdentity(runtime: String?, facade: String?, library: String?) {
    require(runtime == RUNTIME && facade == FACADE_SHA256 && library == LIBRARY) { "native-v2-identity-required" }
  }
  fun acceptedStatus(operation: String, enveloped: Boolean, status: String): Boolean = when(operation) {
    "create" -> !enveloped && status == "created"
    "close" -> !enveloped && status == "destroyed"
    "submit", "pump" -> enveloped && status in setOf("emitted","waiting-imu","waiting-camera","backpressure")
    else -> false
  }
}
