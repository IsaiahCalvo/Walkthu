// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import org.json.JSONArray
import org.json.JSONObject

/** Reads actual source-produced continuity; never grants physical-world authority. */
internal object ContinuityChecks {
  private val scope = listOf("source_clock", "clock_epoch", "frame_epoch")
  private val identities = listOf("engine_generation", "source_owned_engine_generation", "observer_local_instance_epoch", "diagnostic_owner_epoch")
  private fun text(value: JSONObject, key: String): String = value.get(key) as? String ?: error("exact-string-required")
  fun same(left: Any?, right: Any?): Boolean = when {
    left is JSONObject && right is JSONObject -> {
      val keys = left.keys().asSequence().toSet()
      keys == right.keys().asSequence().toSet() && keys.all { same(left.get(it), right.get(it)) }
    }
    left is JSONArray && right is JSONArray -> left.length() == right.length() && (0 until left.length()).all { same(left.get(it), right.get(it)) }
    else -> left == right
  }
  private fun count(value: JSONObject, key: String, expected: Long) {
    val raw = value.get(key)
    check((raw is Int || raw is Long) && (raw as Number).toLong() == expected)
  }
  private fun generation(value: JSONObject, key: String): String {
    val raw = value.get(key) as? String ?: error("generation-string-required")
    check(Regex("[1-9][0-9]{0,19}").matches(raw))
    check(raw.length < 20 || raw <= "18446744073709551615")
    return raw
  }
  fun fresh(created: JSONObject, context: JSONObject, declaration: JSONObject): JSONObject {
    val r = created.getJSONObject("continuity_registration")
    check(text(r, "contract") == "basalt-trial-continuity-registration-v1" && r.get("complete") == true)
    count(r, "frame_sequence_at_registration", 0); count(r, "initialization_count", 1); count(r, "world_establishment_count", 0)
    check(r.isNull("physical_same_world"))
    for (key in identities + "world_generation") generation(r, key)
    check(text(r, "world_generation") == text(r, "source_owned_engine_generation"))
    val handle = r.get("handle")
    check((handle is Int || handle is Long) && (handle as Number).toLong() in 1L..2147483647L)
    check(same(handle, created.get("handle")))
    check(text(r, "restart_key") == text(declaration, "frame_epoch") + ":" + handle.toString())
    for (key in scope) check(text(r, key) == text(declaration, key))
    val model = r.getJSONObject("context")
    check(model.keys().asSequence().toSet() == setOf("calibration_sha256", "config_sha256", "image_processing_identity"))
    for (key in listOf("calibration_sha256", "config_sha256", "image_processing_identity")) check(text(model, key) == text(context, key))
    return r
  }
  fun emission(diagnostic: JSONObject, registration: JSONObject, expected: JSONObject, index: Int) {
    val c = diagnostic.getJSONObject("solver_continuity")
    check(text(c, "contract") == "basalt-trial-continuity-v1" && c.get("complete") == true)
    check(same(c.getJSONObject("registration"), registration))
    count(c, "initialization_count", 1); count(c, "world_establishment_count", 1)
    count(c, "source_emission_revision", 0)
    check(text(c, "phase") == "sealed-post-optimize-and-marginalize-emission")
    check(text(c, "frame_sequence") == (index + 1).toString())
    for (key in identities) check(generation(c, key) == generation(registration, key))
    check(same(c.get("handle"), registration.get("handle")))
    check(c.isNull("physical_same_world") && c.isNull("physical_accuracy") && c.get("provider_recovery_authorized") == false)
    val observer = diagnostic.getJSONObject("source_support_observer")
    check(generation(observer, "local_instance_epoch") == generation(registration, "observer_local_instance_epoch"))
    check(generation(diagnostic.getJSONObject("current_observation_reprojection"), "diagnostic_owner_epoch") == generation(registration, "diagnostic_owner_epoch"))
    check(same(observer.get("reactor_handle"), registration.get("handle")))
    for (key in scope) check(text(c, key) == text(registration, key) && text(observer, key) == text(registration, key))
    for ((certificateKey, expectedKey) in listOf("target_ns" to "target_ns", "consumed_raw_imu_ns" to "consumed_imu_ns")) {
      check(text(c, certificateKey) == text(expected, expectedKey))
      check(text(observer, certificateKey) == text(expected, expectedKey))
      check(text(diagnostic, expectedKey) == text(expected, expectedKey))
    }
  }
  fun retirement(value: JSONObject, registration: JSONObject, lastTarget: String) {
    check(text(value, "contract") == "basalt-trial-continuity-retirement-v1")
    check(value.get("retired") == true && value.get("complete") == true && value.get("eof_finished") == true)
    check(value.get("pending_camera_discarded") == false && same(value.getJSONObject("registration"), registration))
    count(value, "initialization_count", 1); count(value, "world_establishment_count", 1)
    for (key in listOf("engine_generation", "source_owned_engine_generation")) check(generation(value, key) == generation(registration, key))
    check(text(value, "last_frame_sequence") == "8" && text(value, "last_target_ns") == lastTarget)
    check(value.isNull("physical_same_world") && value.get("provider_recovery_authorized") == false)
  }

  /** These authored mutations test this same reader; they are not IPC/native evidence. */
  fun authoredControls(): Int {
    val declaration = JSONObject().put("source_clock", "authored").put("clock_epoch", "authored-clock").put("frame_epoch", "authored-frame")
    val model = JSONObject().put("calibration_sha256", "a").put("config_sha256", "b").put("image_processing_identity", "authored")
    val r = JSONObject().put("contract", "basalt-trial-continuity-registration-v1").put("complete", true)
      .put("frame_sequence_at_registration", 0).put("initialization_count", 1).put("world_establishment_count", 0)
      .put("physical_same_world", JSONObject.NULL).put("handle", 1).put("restart_key", "authored-frame:1").put("context", model)
    for (key in scope) r.put(key, declaration.get(key))
    for (key in identities + "world_generation") r.put(key, "1")
    val created = JSONObject().put("handle", 1).put("continuity_registration", r)
    fresh(created, model, declaration)
    val expected = JSONObject().put("target_ns", "10").put("consumed_imu_ns", "11")
    val c = JSONObject(r.toString()).put("contract", "basalt-trial-continuity-v1").put("registration", r)
      .put("world_establishment_count", 1).put("source_emission_revision", 0).put("phase", "sealed-post-optimize-and-marginalize-emission")
      .put("frame_sequence", "1").put("target_ns", "10").put("consumed_raw_imu_ns", "11")
      .put("physical_accuracy", JSONObject.NULL).put("provider_recovery_authorized", false)
    val observer = JSONObject().put("local_instance_epoch", "1").put("reactor_handle", 1).put("target_ns", "10").put("consumed_raw_imu_ns", "11")
    for (key in scope) observer.put(key, declaration.get(key))
    val d = JSONObject().put("solver_continuity", c).put("source_support_observer", observer)
      .put("current_observation_reprojection", JSONObject().put("diagnostic_owner_epoch", "1"))
      .put("target_ns", "10").put("consumed_imu_ns", "11")
    emission(d, r, expected, 0)
    val retired = JSONObject().put("contract", "basalt-trial-continuity-retirement-v1").put("retired", true).put("complete", true)
      .put("eof_finished", true).put("pending_camera_discarded", false).put("registration", r).put("initialization_count", 1)
      .put("world_establishment_count", 1).put("engine_generation", "1").put("source_owned_engine_generation", "1")
      .put("last_frame_sequence", "8").put("last_target_ns", "10").put("physical_same_world", JSONObject.NULL).put("provider_recovery_authorized", false)
    retirement(retired, r, "10")
    var rejected = 0
    fun rejects(action: () -> Unit) {
      var failed = false
      try { action() } catch (_: Exception) { failed = true }
      check(failed); rejected++
    }
    for ((key, bad) in listOf("initialization_count" to 2, "world_establishment_count" to 1, "handle" to 2, "engine_generation" to "0",
        "world_generation" to "2", "restart_key" to "foreign", "initialization_count" to 1.5, "world_establishment_count" to "0")) {
      val mutation = JSONObject(created.toString()); mutation.getJSONObject("continuity_registration").put(key, bad)
      rejects { fresh(mutation, model, declaration) }
    }
    for ((key, bad) in listOf("initialization_count" to 2, "world_establishment_count" to 2, "engine_generation" to "2",
        "source_owned_engine_generation" to "2", "observer_local_instance_epoch" to "2", "diagnostic_owner_epoch" to "2", "handle" to 2,
        "initialization_count" to 1.5, "world_establishment_count" to "1", "engine_generation" to 1, "frame_sequence" to 1)) {
      val mutation = JSONObject(d.toString()); mutation.getJSONObject("solver_continuity").put(key, bad)
      rejects { emission(mutation, r, expected, 0) }
    }
    for ((key, bad) in listOf("initialization_count" to 2, "world_establishment_count" to 2, "engine_generation" to "2", "source_owned_engine_generation" to "2")) {
      val mutation = JSONObject(retired.toString()).put(key, bad)
      rejects { retirement(mutation, r, "10") }
    }
    check(rejected == 23)
    return rejected
  }
}
