package expo.modules.walkthuindoorcapture

import java.nio.ByteBuffer

/** Authored JVM sampler/prop-lifetime checks, not Android/hardware qualification. */
fun main() {
  var checks = 0
  fun verify(value: Boolean) { check(value); checks += 1 }
  val settings = CaptureOutputSettings()
  settings.setActive(true)
  verify(!settings.active) // active-first must wait until all props have committed.
  settings.setProfile("tracking-320x240")
  verify(!settings.active && settings.profile == CaptureOutputProfile.DIAGNOSTIC)
  verify(settings.commit(false) == null && settings.active && settings.profile == CaptureOutputProfile.TRACKING)
  settings.setProfile("diagnostic-160x120")
  verify(settings.profile == CaptureOutputProfile.TRACKING)
  verify(settings.commit(true) == "output-profile-changed-reset-required" && !settings.active)
  verify(settings.commit(false) == null && !settings.active) // no silent restart on another prop batch.
  settings.setActive(true); settings.commit(false); verify(!settings.active)
  settings.setActive(false); settings.commit(false); verify(!settings.active)
  settings.setActive(true); settings.commit(false); verify(settings.active)
  val reverseOrder = CaptureOutputSettings()
  reverseOrder.setProfile("tracking-320x240"); reverseOrder.setActive(true)
  verify(reverseOrder.commit(false) == null && reverseOrder.active && reverseOrder.profile == CaptureOutputProfile.TRACKING)
  verify(reverseOrder.commit(true) == null && reverseOrder.active)
  reverseOrder.setProfile("tracking-1280x720")
  verify(reverseOrder.commit(true) == "output-profile-invalid" && !reverseOrder.active)
  verify(CaptureOutputProfile.fromWire(null) == CaptureOutputProfile.DIAGNOSTIC && CaptureOutputProfile.fromWire("") == null)
  val input = ByteBuffer.allocate(640 * 480)
  for (y in 0 until 480) for (x in 0 until 640) input.put(y * 640 + x, ((x + 3 * y) % 251).toByte())
  val g = ImageGeometry(640,480,0,0,640,480,640,1,270)
  val oldDefault = copyGray(input, g)
  val explicitDefault = copyGray(input, g, CaptureOutputProfile.DIAGNOSTIC)
  verify(oldDefault.width == 160 && oldDefault.height == 120 && oldDefault.bytes.contentEquals(explicitDefault.bytes))
  val tracking = copyGray(input, g, CaptureOutputProfile.TRACKING)
  verify(tracking.width == 320 && tracking.height == 240 && tracking.bytes.size == 76800)
  for (y in 0 until 240) for (x in 0 until 320) verify(tracking.bytes[y * 320 + x] == input.get((2 * y + 1) * 640 + 2 * x + 1))
  val wide = copyGray(input, ImageGeometry(640,480,0,0,640,360,640,1,0), CaptureOutputProfile.TRACKING)
  verify(wide.width == 320 && wide.height == 180)
  val tall = copyGray(ByteBuffer.allocate(120 * 640), ImageGeometry(120,640,0,0,120,640,120,1,90), CaptureOutputProfile.TRACKING)
  verify(tall.width == 45 && tall.height == 240)
  val small = copyGray(ByteBuffer.allocate(8 * 6), ImageGeometry(8,6,1,1,7,5,8,1,180), CaptureOutputProfile.TRACKING)
  verify(small.width == 6 && small.height == 4) // no upsample and no rotation.
  verify(input.position() == 0 && input.limit() == 640 * 480)
  println("Capture output profile controls: $checks authored checks passed")
}
