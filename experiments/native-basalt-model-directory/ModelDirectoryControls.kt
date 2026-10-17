// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import java.io.File
import java.nio.file.Files

/** Executes the production helper, using only new test-owned filesystem paths. */
fun main(args: Array<String>) {
  require(args.size == 1)
  val output = File(args.single()).canonicalFile
  require(output.isDirectory)
  val scratch = Files.createTempDirectory(output.toPath(), "model-directory-").toFile()
  var passed = 0
  val leaf = "walkthu-native-basalt-models"
  fun root(name: String) = File(scratch, name).also { check(it.mkdir()) }
  fun refuses(action: () -> Unit) {
    var rejected = false
    try { action() } catch (_: Exception) { rejected = true }
    check(rejected)
  }
  fun case(action: () -> Unit) { action(); passed++ }
  case {
    val parent = root("normal")
    for (name in listOf(leaf, "walkthu-native-basalt-models-v2", "standalone-v2-models")) {
      var modes = 0
      val child = ModelDirectory.prepare(parent, name, fresh = true) { check(it.parentFile == parent); modes++ }
      check(modes == 1 && child.isDirectory && child == File(parent, name).canonicalFile)
    }
  }
  case {
    val actual = root("root-alias-target")
    val alias = File(scratch, "trusted-root-alias")
    Files.createSymbolicLink(alias.toPath(), actual.toPath())
    val child = ModelDirectory.prepare(alias, leaf, fresh = false) { check(it.parentFile == actual) }
    check(child == File(actual, leaf) && child.canonicalFile == child.absoluteFile)
    check(Files.isSymbolicLink(alias.toPath()))
  }
  case {
    val parent = root("reuse")
    val existing = File(parent, leaf); check(existing.mkdir())
    val sentinel = File(existing, "model-sentinel"); sentinel.writeText("unchanged")
    var modes = 0
    check(ModelDirectory.prepare(parent, leaf, fresh = false) { modes++ } == existing)
    check(sentinel.readText() == "unchanged" && modes == 1)
  }
  case {
    val parent = root("fresh-existing")
    check(File(parent, leaf).mkdir()); var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = true) { modes++ } }
    check(modes == 0)
  }
  case {
    val parent = root("regular-child"); val existing = File(parent, leaf); existing.writeText("unchanged")
    var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = false) { modes++ } }
    check(existing.readText() == "unchanged" && modes == 0)
  }
  case {
    val parent = root("child-escape"); val target = root("outside-owned-target")
    val link = File(parent, leaf); Files.createSymbolicLink(link.toPath(), target.toPath()); var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = false) { modes++ } }
    check(modes == 0 && Files.isSymbolicLink(link.toPath()) && target.list()!!.isEmpty())
  }
  case {
    val parent = root("child-inside-alias"); val target = File(parent, "other"); check(target.mkdir())
    val link = File(parent, leaf); Files.createSymbolicLink(link.toPath(), target.toPath()); var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = false) { modes++ } }
    check(modes == 0 && Files.isSymbolicLink(link.toPath()))
  }
  case {
    val parent = root("dangling-child"); val missing = File(scratch, "missing-owned-target")
    val link = File(parent, leaf); Files.createSymbolicLink(link.toPath(), missing.toPath()); var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = false) { modes++ } }
    check(modes == 0 && Files.isSymbolicLink(link.toPath()) && !missing.exists())
  }
  case {
    val parent = root("invalid-leaves"); var modes = 0
    for (name in listOf("", ".", "..", "../escape", "/absolute", "other", "foo/bar", "foo\\bar", "models\u0000")) {
      refuses { ModelDirectory.prepare(parent, name, fresh = false) { modes++ } }
    }
    check(modes == 0 && parent.list()!!.isEmpty())
  }
  case {
    val notDirectory = File(scratch, "root-is-file"); notDirectory.writeText("unchanged"); var modes = 0
    refuses { ModelDirectory.prepare(notDirectory, leaf, fresh = false) { modes++ } }
    check(notDirectory.readText() == "unchanged" && modes == 0)
  }
  case {
    val parent = root("post-mode-alias"); val target = root("post-mode-outside-owned-target")
    var modes = 0
    refuses {
      ModelDirectory.prepare(parent, leaf, fresh = true) {
        modes++; check(it.delete()); Files.createSymbolicLink(it.toPath(), target.toPath())
      }
    }
    check(modes == 1 && Files.isSymbolicLink(File(parent, leaf).toPath()))
  }
  case {
    val parent = root("mode-failure"); var modes = 0
    refuses { ModelDirectory.prepare(parent, leaf, fresh = true) { modes++; throw SecurityException("authored-mode-failure") } }
    check(modes == 1 && File(parent, leaf).isDirectory)
  }
  println("{\"status\":\"passed-pure-production-helper-only\",\"cases\":" + passed + ",\"Android_chmod_or_JNI_exercised\":false}")
  check(passed == 12)
}
