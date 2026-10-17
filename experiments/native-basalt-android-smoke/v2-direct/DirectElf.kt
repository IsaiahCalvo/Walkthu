// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.content.Context
import android.os.Process
import android.system.Os
import android.system.OsConstants
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import org.json.JSONObject

/** Standalone first-load experiment, never the production ExtractedElfV2 gate.
 * Identity attests extracted bytes, not mapped pages, APK identity or accuracy. */
internal object DirectElf {
  data class Identity(val path: String, val hash: String, val bytes: Long,
    val device: Long, val inode: Long, val modified: Long, val mode: Int) {
    fun journal() = JSONObject().put("path", path).put("sha256", hash).put("bytes", bytes)
      .put("device", device).put("inode", inode).put("modified_seconds", modified)
      .put("mode", mode).put("scope", "extracted-regular-readonly-file-not-mapped-page-attestation")
  }
  fun inspect(context: Context, name: String, expected: String): Identity {
    check(Process.is64Bit() && Regex("[0-9a-f]{64}").matches(expected))
    check(name == "libwalkthu_basalt_batch_v2.so" || name == "libc++_shared.so")
    val directory = context.applicationInfo.nativeLibraryDir ?: error("extracted-directory-required")
    val file = File(directory, name)
    check(!file.path.contains("!/") && file.absolutePath == file.canonicalPath)
    val before = Os.lstat(file.path)
    check(OsConstants.S_ISREG(before.st_mode) && before.st_size in 64L..134217728L && !file.canWrite())
    val hash = MessageDigest.getInstance("SHA-256")
    val header = ByteArray(20)
    FileInputStream(file).use { stream ->
      val opened = Os.fstat(stream.fd)
      check(opened.st_dev == before.st_dev && opened.st_ino == before.st_ino && opened.st_size == before.st_size)
      var size = 0L
      val block = ByteArray(16384)
      while (true) {
        val n = stream.read(block); if (n < 0) break
        if (size < 20) System.arraycopy(block, 0, header, size.toInt(), minOf(n, 20 - size.toInt()))
        size += n; check(size <= before.st_size); hash.update(block, 0, n)
      }
      val finished = Os.fstat(stream.fd)
      check(size == before.st_size && finished.st_dev == opened.st_dev && finished.st_ino == opened.st_ino
        && finished.st_size == opened.st_size && finished.st_mtime == opened.st_mtime)
    }
    check(header[0] == 127.toByte() && header[1] == 69.toByte() && header[2] == 76.toByte()
      && header[3] == 70.toByte() && header[4] == 2.toByte() && header[5] == 1.toByte()
      && header[18] == 62.toByte() && header[19] == 0.toByte()) // exact x86_64 only
    val digest = hash.digest().joinToString("") { "%02x".format(it) }
    check(digest == expected)
    val after = Os.lstat(file.path)
    check(before.st_dev == after.st_dev && before.st_ino == after.st_ino && before.st_size == after.st_size
      && before.st_mtime == after.st_mtime && before.st_mode == after.st_mode && !file.canWrite())
    return Identity(file.path, digest, before.st_size, before.st_dev, before.st_ino, before.st_mtime, before.st_mode)
  }
  fun load(context: Context): Pair<Identity, Identity> {
    val runtime = inspect(context, "libc++_shared.so", BuildConfig.SMOKE_RUNTIME_SHA256)
    val library = inspect(context, "libwalkthu_basalt_batch_v2.so", BuildConfig.SMOKE_V2_LIBRARY_SHA256)
    System.load(library.path)
    check(library == inspect(context, "libwalkthu_basalt_batch_v2.so", BuildConfig.SMOKE_V2_LIBRARY_SHA256))
    check(runtime == inspect(context, "libc++_shared.so", BuildConfig.SMOKE_RUNTIME_SHA256))
    return library to runtime
  }
}
