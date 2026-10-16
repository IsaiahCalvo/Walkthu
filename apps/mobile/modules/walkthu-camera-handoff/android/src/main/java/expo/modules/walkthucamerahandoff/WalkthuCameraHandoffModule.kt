package expo.modules.walkthucamerahandoff

import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

/** Shared native singleton; this module has no ARCore/CameraX/Google dependency. */
object CameraHandoff {
  val core = CameraHandoffCore(SystemClock::elapsedRealtimeNanos) { UUID.randomUUID().toString() }
}

class WalkthuCameraHandoffModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WalkthuCameraHandoff")
    Function("protocol") { "native-checked-arcore-reservation-v1" }
    // Sync cancellation must be visible while MAIN is busy preparing/resuming an SDK session.
    Function("cancelReservation") { reservationId: String -> CameraHandoff.core.cancelReservation(reservationId) }
    Function("inspectReservation") { reservationId: String -> CameraHandoff.core.inspect(reservationId) }
    Function("prepareUnbrokeredCameraUse") { CameraHandoff.core.prepareUnbrokeredCameraUse() }
    Function("markUnbrokeredCameraUse") { CameraHandoff.core.markUnbrokeredCameraUse() }
    // No JS proof setters, capture registration, SDK-closed assertions or native ticket factories.
  }
}
