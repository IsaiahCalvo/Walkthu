// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.content.Context
import android.os.Process
import android.system.Os
import android.system.OsConstants
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/** Fixed packaged path only. This never downloads, extracts, or accepts a JS path. */
internal object ExtractedElfV2 {
  data class Identity(val path: String, val sha256: String, val abi: String, val bytes: Long,
    val device: Long, val inode: Long, val modified: Long, val receipt: String, val runtimeProof: String) {
    fun publicFields(): Map<String,Any?> = mapOf("artifactSha256" to sha256, "abi" to abi,
      "bytes" to bytes, "sourceReceiptSha256" to receipt, "nativeRuntimeProofSha256" to runtimeProof,
      "identityScope" to "extracted-regular-file-hash-not-package-or-mapped-page-attestation",
      "androidRuntimeQualified" to false, "hardwareQualified" to false) + NativeV2Contract.fields()
  }
  fun inspect(context: Context): Identity {
    require(Process.is64Bit()) { "unsupported-32-bit-process" }
    val receipt = BuildConfig.NATIVE_BASALT_V2_SOURCE_RECEIPT_SHA256
    require(Regex("[0-9a-f]{64}").matches(receipt)) { "native-source-receipt-unavailable" }
    // A successful link/static inspection is not a runtime admission. Packaging
    // must independently bind a completed Android runtime proof; absent is safe.
    require(Regex("[0-9a-f]{64}").matches(BuildConfig.NATIVE_BASALT_V2_RUNTIME_PROOF_SHA256)) { "native-v2-runtime-proof-unavailable" }
    val directory = context.applicationInfo.nativeLibraryDir ?: error("native-library-directory-unavailable")
    require(!directory.contains("!/")) { "apk-direct-mapping-unsupported" }
    val file = File(directory, "libwalkthu_basalt_batch_v2.so")
    require(file.absolutePath == file.canonicalPath && !file.path.contains("!/")) { "non-extracted-library-unsupported" }
    val before = Os.lstat(file.path)
    require(OsConstants.S_ISREG(before.st_mode) && before.st_size in 64..134217728 && !file.canWrite()) { "regular-readonly-extracted-elf-required" }
    val head = ByteArray(20)
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { stream ->
      val opened = Os.fstat(stream.fd)
      require(opened.st_dev == before.st_dev && opened.st_ino == before.st_ino && opened.st_size == before.st_size)
      var total = 0L; val block = ByteArray(16384)
      while (true) { val n = stream.read(block); if(n < 0) break
        if(total < head.size) System.arraycopy(block,0,head,total.toInt(),minOf(n,head.size-total.toInt()))
        total += n; require(total <= 134217728); digest.update(block,0,n)
      }
      require(total == before.st_size)
    }
    require(head[0] == 0x7f.toByte() && head[1] == 69.toByte() && head[2] == 76.toByte() && head[3] == 70.toByte()
      && head[4] == 2.toByte() && head[5] == 1.toByte()) { "elf64-little-endian-required" }
    val machine = (head[18].toInt() and 255) or ((head[19].toInt() and 255) shl 8)
    val abi = when(machine) { 183 -> "arm64-v8a"; 62 -> "x86_64"; else -> error("unsupported-elf-machine") }
    val expected = if(abi == "arm64-v8a") BuildConfig.NATIVE_BASALT_V2_ARM64_SHA256 else BuildConfig.NATIVE_BASALT_V2_X86_64_SHA256
    val hash = digest.digest().joinToString("") { "%02x".format(it) }
    require(Regex("[0-9a-f]{64}").matches(expected) && hash == expected) { "native-artifact-not-admitted" }
    val after = Os.lstat(file.path)
    require(before.st_dev == after.st_dev && before.st_ino == after.st_ino && before.st_size == after.st_size && before.st_mtime == after.st_mtime) { "native-file-changed" }
    return Identity(file.path,hash,abi,before.st_size,before.st_dev,before.st_ino,before.st_mtime,receipt,
      BuildConfig.NATIVE_BASALT_V2_RUNTIME_PROOF_SHA256)
  }
  fun load(context: Context): Identity {
    val before = inspect(context)
    System.load(before.path)
    val after = inspect(context)
    require(before == after) { "native-file-changed-during-load" }
    return after
  }
}
