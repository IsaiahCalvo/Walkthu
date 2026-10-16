package expo.modules.walkthuarcorepose

import kotlin.math.abs

/** Mechanical transport guards only; none of these establish physical accuracy. */
internal class PoseClock {
  private var last = 0L
  var sealed = false
    private set
  fun accept(timestamp: Long): String {
    if (sealed) return "clock-sealed"
    if (timestamp == 0L && last == 0L) return "not-yet-captured"
    if (timestamp <= 0L) { sealed = true; return "clock-rollback" }
    if (timestamp < last) { sealed = true; return "clock-rollback" }
    if (timestamp == last) return "duplicate"
    last = timestamp
    return "new"
  }
}

internal class PoseAck(private val scope: String) {
  private var ordinal = 0L
  private var pending: String? = null
  private var published = false
  private var retired = false
  @Synchronized fun offer(): String? {
    if (retired || pending != null || ordinal == Long.MAX_VALUE) return null
    ordinal += 1
    published = false
    return "$scope:$ordinal".also { pending = it }
  }
  @Synchronized fun markPublished(token: String): Boolean {
    if (retired || token != pending || published) return false
    published = true
    return true
  }
  @Synchronized fun acknowledge(token: String): Boolean {
    if (retired || token != pending || !published) return false
    pending = null
    published = false
    return true
  }
  @Synchronized fun withdrawUnpublished(token: String): Boolean {
    if (retired || token != pending || published) return false
    pending = null
    return true
  }
  @Synchronized fun retire() { retired = true; pending = null; published = false }
}

internal fun validPose(translation: FloatArray, quaternion: FloatArray): Boolean {
  if (translation.size != 3 || quaternion.size != 4 ||
    translation.any { !it.isFinite() } || quaternion.any { !it.isFinite() }) return false
  val norm = quaternion.sumOf { it.toDouble() * it.toDouble() }
  return norm.isFinite() && abs(norm - 1.0) <= 0.001
}

internal fun validReferenceLimit(metres: Double): Boolean = metres.isFinite() && metres > 0.0 && metres <= 8.0
internal fun withinReferenceLimit(translation: FloatArray, metres: Double): Boolean =
  validReferenceLimit(metres) && translation.size == 3 && translation.all { it.isFinite() } &&
    kotlin.math.sqrt(translation.sumOf { it.toDouble() * it.toDouble() }) <= metres

/** Fixed one-degree agreement is an engineering consistency gate, not gravity/accuracy proof. */
internal fun consistentUpNormal(normals: List<FloatArray>, incomplete: Boolean): FloatArray? {
  if (incomplete || normals.isEmpty() || normals.size > 8) return null
  val norms = normals.map { vector ->
    if (vector.size != 3 || vector.any { !it.isFinite() }) return null
    vector.sumOf { it.toDouble() * it.toDouble() }.also { if (abs(it - 1.0) > 0.001) return null }
  }
  for (i in normals.indices) for (j in 0 until i) {
    val dot = normals[i].indices.sumOf { normals[i][it].toDouble() * normals[j][it].toDouble() }
    if (dot / kotlin.math.sqrt(norms[i] * norms[j]) < 0.9998476951563913) return null
  }
  return normals.first().copyOf()
}

/** Own-module exclusion only. The consumer must separately exclude CameraX/Expo camera. */
internal object CameraLease {
  private var owner: String? = null
  private var lease: String? = null
  private var state = "idle"
  private var released: String? = null
  @Synchronized fun acquire(ownerId: String, token: String): Boolean {
    if (token.isBlank() || token.length > 128 || owner != null) return false
    owner = ownerId; lease = token; state = "active"
    return true
  }
  @Synchronized fun closing(ownerId: String) { if (owner == ownerId) state = "closing" }
  @Synchronized fun release(ownerId: String): Boolean {
    if (owner != ownerId) return false
    released = lease; owner = null; lease = null; state = "idle"
    return true
  }
  @Synchronized fun inspect(token: String): String =
    if (lease == token) state else if (released == token) "released" else "unknown"
}
