// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import java.io.File

/** The root comes only from Context.noBackupFilesDir, never from a request.
 * Android may expose that trusted root through a legitimate user/data alias.
 * Normalize the root first; aliases of the fixed child remain forbidden. */
internal object ModelDirectory {
  private val leaves = setOf("walkthu-native-basalt-models", "walkthu-native-basalt-models-v2", "standalone-v2-models")

  fun prepare(trustedRoot: File, leaf: String, fresh: Boolean, privateMode: (File) -> Unit): File {
    require(leaf in leaves) { "model-directory-fixed-leaf" }
    val root = trustedRoot.canonicalFile
    require(root.isDirectory) { "model-directory-trusted-root" }
    val child = File(root, leaf)
    fun unaliasedChild() {
      require(child.parentFile == root && child.absoluteFile == child.canonicalFile) { "model-directory-child-alias" }
    }
    unaliasedChild()
    require(!fresh || !child.exists()) { "model-directory-not-fresh" }
    // A dangling symlink cannot pass mkdir, even if File.exists is false.
    require(if (child.exists()) child.isDirectory else child.mkdir()) { "model-directory-child-not-directory" }
    unaliasedChild()
    privateMode(child) // Android callers retain their existing chmod0700 operation.
    require(child.isDirectory) { "model-directory-child-disappeared" }
    unaliasedChild()
    return child
  }
}
