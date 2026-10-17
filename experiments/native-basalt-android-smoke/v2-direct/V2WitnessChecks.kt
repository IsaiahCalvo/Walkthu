// SPDX-License-Identifier: MIT
package expo.modules.walkthunativebasalt

import org.json.JSONArray
import org.json.JSONObject

/** Independent expectation frozen before JNI submit; no backend-derived keys. */
internal object V2WitnessChecks {
  data class Expected(val contextUtf8: String, val registrationUtf8: String,
    val sourceNs: String, val captureId: String, val ordinal: Int,
    val width: Int, val height: Int, val stride: Int, val packedGraySha256: String)
  data class Snapshot(val bodyUtf8: String, val sha256: String, val keyCount: Int)
  fun text(j: JSONObject, key: String): String = j.get(key) as? String ?: error("exact-string-required")
  fun integer(value: Any?, minimum: Long = 0, maximum: Long = Int.MAX_VALUE.toLong()): Long {
    check(value is Int || value is Long)
    return (value as Number).toLong().also { check(it in minimum..maximum) }
  }
  private fun keys(j: JSONObject, expected: Set<String>) { check(j.keys().asSequence().toSet() == expected) }
  fun read(envelope: JSONObject, expected: Expected): Snapshot {
    keys(envelope, setOf("protocol", "backend_reply", "frontend_witness"))
    check(text(envelope, "protocol") == "walkthu-native-jni-batch/v2")
    envelope.getJSONObject("backend_reply")
    val wrapper = envelope.getJSONObject("frontend_witness")
    keys(wrapper, setOf("body_utf8", "sha256"))
    val body = text(wrapper, "body_utf8")
    check(body.toByteArray(Charsets.UTF_8).size in 1..262144)
    val digest = NativeWire.sha(body.toByteArray(Charsets.UTF_8))
    check(digest == text(wrapper, "sha256"))
    val witness = NativeWire.json(body.toByteArray(Charsets.UTF_8), 262144)
    keys(witness, setOf("schema", "phase", "native_context", "registration", "source_ns", "capture_id", "ordinal",
      "resolution", "source_row_stride", "source_valid", "owned_gray_layout", "owned_gray_bytes", "owned_gray_sha256",
      "affine_layout", "affines_utf8", "affines_sha256", "camera_keys", "frontend_and_backend_artifact_sha256",
      "source_artifact_scope", "native_qualified", "physical_accuracy"))
    check(text(witness, "schema") == "walkthu-native-prebackend-frontend-witness/v2")
    check(text(witness, "phase") == "after-frontend-before-backend-camera-enqueue")
    val context = JSONObject(expected.contextUtf8)
    check(ContinuityChecks.same(witness.getJSONObject("native_context"), context))
    check(ContinuityChecks.same(witness.getJSONObject("registration"), JSONObject(expected.registrationUtf8)))
    check(text(witness, "source_ns") == expected.sourceNs && text(witness, "capture_id") == expected.captureId)
    check(integer(witness.get("ordinal")) == expected.ordinal.toLong())
    val resolution = witness.getJSONArray("resolution")
    check(resolution.length() == 2 && integer(resolution.get(0), 64, 320) == expected.width.toLong()
      && integer(resolution.get(1), 64, 240) == expected.height.toLong())
    check(integer(witness.get("source_row_stride"), 64, 16384) == expected.stride.toLong())
    check(witness.get("source_valid") == true && text(witness, "owned_gray_layout") == "packed-row-major-original-row-order")
    check(integer(witness.get("owned_gray_bytes"), 1, 76800) == (expected.width * expected.height).toLong())
    check(text(witness, "owned_gray_sha256") == expected.packedGraySha256)
    check(text(witness, "frontend_and_backend_artifact_sha256") == text(context, "artifact_sha256"))
    check(text(witness, "source_artifact_scope") == "same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt")
    check(witness.get("native_qualified") == false && witness.isNull("physical_accuracy"))
    check(context.get("native_qualified") == false && context.isNull("physical_accuracy") && context.isNull("camera_imu_mapping_qualification"))
    check(text(witness, "affine_layout") == "Eigen-SE2-2x3-column-major; xy indices4,5")
    val affines = text(witness, "affines_utf8")
    check(affines.toByteArray(Charsets.UTF_8).size in 1..131072 && NativeWire.sha(affines.toByteArray(Charsets.UTF_8)) == text(witness, "affines_sha256"))
    val rows = NativeWire.json(("{\"rows\":" + affines + "}").toByteArray(Charsets.UTF_8), 131100).getJSONArray("rows")
    check(rows.length() <= 512)
    val ids = JSONArray(); val seen = mutableSetOf<Long>()
    for (i in 0 until rows.length()) {
      val pair = rows.getJSONArray(i); check(pair.length() == 2)
      val id = integer(pair.get(0)); check(seen.add(id)); ids.put(id.toInt())
      val affine = pair.getJSONArray(1); check(affine.length() == 6)
      for (k in 0 until 6) { val raw = affine.get(k); check(raw is Number && raw.toDouble().isFinite()) }
    }
    check(ContinuityChecks.same(witness.getJSONArray("camera_keys"), JSONArray().put(ids)))
    return Snapshot(body, digest, rows.length())
  }
  fun pump(envelope: JSONObject, expected: Expected, original: Snapshot): Snapshot {
    val current = read(envelope, expected)
    check(current.sha256 == original.sha256 && current.bodyUtf8 == original.bodyUtf8)
    return current
  }
  /** Authored mutation controls exercise this same reader, never native proof. */
  fun authoredControls(): Int {
    val context = JSONObject().put("artifact_sha256", "a".repeat(64)).put("native_qualified", false)
      .put("physical_accuracy", JSONObject.NULL).put("camera_imu_mapping_qualification", JSONObject.NULL)
    val registration = JSONObject().put("complete", true).put("handle", 1)
    val expected = Expected(context.toString(), registration.toString(), "100", "authored-capture", 0, 64, 64, 64, "b".repeat(64))
    val affine = "[[0,[1,0,0,1,2,3]]]"
    val witness = JSONObject().put("schema", "walkthu-native-prebackend-frontend-witness/v2")
      .put("phase", "after-frontend-before-backend-camera-enqueue").put("native_context", context).put("registration", registration)
      .put("source_ns", "100").put("capture_id", "authored-capture").put("ordinal", 0)
      .put("resolution", JSONArray().put(64).put(64)).put("source_row_stride", 64).put("source_valid", true)
      .put("owned_gray_layout", "packed-row-major-original-row-order").put("owned_gray_bytes", 4096).put("owned_gray_sha256", "b".repeat(64))
      .put("affine_layout", "Eigen-SE2-2x3-column-major; xy indices4,5").put("affines_utf8", affine)
      .put("affines_sha256", NativeWire.sha(affine.toByteArray(Charsets.UTF_8))).put("camera_keys", JSONArray().put(JSONArray().put(0)))
      .put("frontend_and_backend_artifact_sha256", "a".repeat(64))
      .put("source_artifact_scope", "same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt")
      .put("native_qualified", false).put("physical_accuracy", JSONObject.NULL)
    fun wrap(w: JSONObject): JSONObject {
      val text = w.toString()
      return JSONObject().put("protocol", "walkthu-native-jni-batch/v2").put("backend_reply", JSONObject())
        .put("frontend_witness", JSONObject().put("body_utf8", text).put("sha256", NativeWire.sha(text.toByteArray(Charsets.UTF_8))))
    }
    val original = read(wrap(witness), expected); check(original.keyCount == 1)
    var rejected = 0
    fun rejects(action: () -> Unit) {
      var failed = false; try { action() } catch (_: Exception) { failed = true }
      check(failed); rejected++
    }
    for ((key, bad) in listOf("source_ns" to "101", "capture_id" to "foreign", "ordinal" to "0", "ordinal" to 0.5,
        "owned_gray_sha256" to "c".repeat(64), "source_row_stride" to "64", "source_valid" to false,
        "phase" to "after-backend", "native_qualified" to true)) {
      val mutation = JSONObject(witness.toString()).put(key, bad)
      rejects { read(wrap(mutation), expected) }
    }
    val wrongContext = JSONObject(witness.toString()); wrongContext.getJSONObject("native_context").put("artifact_sha256", "d".repeat(64))
    rejects { read(wrap(wrongContext), expected) }
    val wrongRegistration = JSONObject(witness.toString()); wrongRegistration.getJSONObject("registration").put("handle", 2)
    rejects { read(wrap(wrongRegistration), expected) }
    for (bad in listOf("[[0,[1,0,0,1,2,3]],[0,[1,0,0,1,2,3]]]", "[[0,[1,0,0,1,1e9999,3]]]")) {
      val mutation = JSONObject(witness.toString()).put("affines_utf8", bad).put("affines_sha256", NativeWire.sha(bad.toByteArray(Charsets.UTF_8)))
      rejects { read(wrap(mutation), expected) }
    }
    val badHash = wrap(witness); badHash.getJSONObject("frontend_witness").put("sha256", "0".repeat(64))
    rejects { read(badHash, expected) }
    val changed = "[[0,[1,0,0,1,9,3]]]"
    val changedWitness = JSONObject(witness.toString()).put("affines_utf8", changed)
      .put("affines_sha256", NativeWire.sha(changed.toByteArray(Charsets.UTF_8)))
    read(wrap(changedWitness), expected) // independently valid, but not original submit snapshot
    rejects { pump(wrap(changedWitness), expected, original) }
    check(rejected == 15)
    return rejected
  }
}
