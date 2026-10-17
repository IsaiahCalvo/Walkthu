// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

fun main() {
  var count = 0
  fun control(body: () -> Unit) { body(); count++ }
  fun reject(body: () -> Unit) { var rejected = false; try { body() } catch(_: IllegalArgumentException) { rejected = true }; check(rejected) }
  control { NativeV2Contract.requireIdentity(NativeV2Contract.RUNTIME,NativeV2Contract.FACADE_SHA256,NativeV2Contract.LIBRARY) }
  control { reject { NativeV2Contract.requireIdentity("walkthu-native-jni-batch/v1",NativeV2Contract.FACADE_SHA256,NativeV2Contract.LIBRARY) } }
  control { reject { NativeV2Contract.requireIdentity(NativeV2Contract.RUNTIME,"a423809fbc8c353137cd89fadb3639ae3eda6789b77c6ca87030271cc71fe0cb",NativeV2Contract.LIBRARY) } }
  control { reject { NativeV2Contract.requireIdentity(NativeV2Contract.RUNTIME,NativeV2Contract.FACADE_SHA256,"libwalkthu_basalt_jni.so") } }
  control { reject { NativeV2Contract.requireIdentity(null,null,null) } }
  control { check(NativeV2Contract.fields().keys == setOf("batchRuntimeContract","jniFacadeSha256","libraryBasename")) }
  control { check(NativeV2Contract.acceptedStatus("create",false,"created")) }
  control { check(NativeV2Contract.acceptedStatus("close",false,"destroyed")) }
  for(operation in listOf("submit","pump")) {
    for(status in listOf("emitted","waiting-imu","waiting-camera","backpressure")) {
      control { check(NativeV2Contract.acceptedStatus(operation,true,status)) }
      control { check(!NativeV2Contract.acceptedStatus(operation,false,status)) }
    }
    for(status in listOf("failed","created","destroyed","unknown")) control { check(!NativeV2Contract.acceptedStatus(operation,true,status)) }
  }
  control { check(!NativeV2Contract.acceptedStatus("create",true,"created")) }
  control { check(!NativeV2Contract.acceptedStatus("close",true,"destroyed")) }
  control { check(!NativeV2Contract.acceptedStatus("reset",true,"emitted")) }
  check(count == 35)
  println("NativeV2ContractControls passed $count authored checks; no Android/native runtime executed")
}
