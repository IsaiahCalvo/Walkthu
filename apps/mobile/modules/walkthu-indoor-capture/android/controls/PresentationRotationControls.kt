package expo.modules.walkthuindoorcapture

import java.nio.ByteBuffer

/** Authored real sampler controls; no Android camera/hardware execution. */
object PresentationRotationControls {
@JvmStatic fun main(args: Array<String>) {
  var checks = 0
  fun verify(value: Boolean) { check(value); checks += 1 }
  val base = ImageGeometry(640, 480, 0, 0, 640, 480, 640, 1, 0)
  val pixels = ByteBuffer.allocate(640 * 480)
  for (y in 0 until 480) for (x in 0 until 640) pixels.put(y * 640 + x, ((x + 3 * y) % 251).toByte())
  val reference = copyGray(pixels, base, CaptureOutputProfile.TRACKING)
  for (rotation in listOf(0, 90, 180, 270)) {
    val g = base.copy(rotationDegrees = rotation)
    verify(g.rotationDegrees == rotation) // raw provenance is retained.
    verify(base.sameUnrotatedPixelGeometry(g) && g.sameUnrotatedPixelGeometry(base))
    val actual = copyGray(pixels, g, CaptureOutputProfile.TRACKING)
    verify(actual.width == reference.width && actual.height == reference.height)
    verify(actual.bytes.contentEquals(reference.bytes)) // actual sampler output, not just signature equality.
  }
  val changed = listOf(
    base.copy(width = 639, right = 639), base.copy(height = 479, bottom = 479),
    base.copy(left = 1), base.copy(top = 1), base.copy(right = 639), base.copy(bottom = 479),
    base.copy(rowStride = 641), base.copy(rowStride = 1280, pixelStride = 2),
    // Actual90-degree pixel reorientation swaps source dimensions/layout and must retire.
    ImageGeometry(480, 640, 0, 0, 480, 640, 480, 1, 0)
  )
  for (g in changed) verify(!base.sameUnrotatedPixelGeometry(g))
  var rejected = false
  try { base.sameUnrotatedPixelGeometry(base.copy(rotationDegrees = 45)) } catch (_: IllegalArgumentException) { rejected = true }
  verify(rejected)
  verify(pixels.position() == 0 && pixels.limit() == 640 * 480)
  println("{\"checks\":$checks,\"failed\":0,\"androidCameraExecuted\":false}")
}
}
