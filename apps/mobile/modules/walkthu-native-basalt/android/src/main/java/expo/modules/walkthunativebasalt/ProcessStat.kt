// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

internal object ProcessStat {
  fun startTicks(stat: String): String {
    require(stat.length <= 8192 && stat.indexOf('(') > 0 && stat.lastIndexOf(')') > stat.indexOf('('))
    val tail = stat.substring(stat.lastIndexOf(')')+1).trim().split(Regex("\\s+"))
    require(tail.size >= 20 && Regex("[0-9]+").matches(tail[19]))
    return tail[19]
  }
}
