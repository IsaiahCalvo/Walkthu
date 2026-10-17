// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.FileInputStream

internal object ProcessEvidence {
  fun read(pid: Int): String {
    require(pid > 0)
    val fd = Os.open("/proc/$pid/stat",OsConstants.O_RDONLY or OsConstants.O_CLOEXEC,0)
    val data = FileInputStream(fd).use { input ->
      val buffer = ByteArray(8193); var used = 0
      while(used < buffer.size) { val n = input.read(buffer,used,buffer.size-used); if(n < 0) break; used += n }
      require(used <= 8192); buffer.copyOf(used)
    }
    return ProcessStat.startTicks(String(data,Charsets.US_ASCII))
  }
  /** null is unknown/unsupported, never silently treated as process absence. */
  fun oldProcessAbsent(pid: Int, ticks: String): Boolean? {
    return try {
      Os.stat("/proc/$pid/stat")
      read(pid) != ticks
    } catch(e: ErrnoException) {
      if(e.errno == OsConstants.ENOENT || e.errno == OsConstants.ESRCH) true else null
    } catch(_: Exception) { null }
  }
}
