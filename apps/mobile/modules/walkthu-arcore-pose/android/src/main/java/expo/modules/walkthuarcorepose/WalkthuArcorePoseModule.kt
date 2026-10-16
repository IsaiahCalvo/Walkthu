package expo.modules.walkthuarcorepose

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WalkthuArcorePoseModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WalkthuArcorePose")
    Function("cameraLeaseState") { token: String -> "unknown" }
    View(ArcorePoseView::class) {
      Events("onPoseStatus", "onPose")
      Prop("enabled") { view: ArcorePoseView, enabled: Boolean -> view.setCaptureEnabled(enabled) }
      Prop("maximumReferenceDistanceMetres") { view: ArcorePoseView, metres: Double -> view.setReferenceLimit(metres) }
      Prop("planeUpEvidenceEnabled") { view: ArcorePoseView, enabled: Boolean -> view.setPlaneUpEvidence(enabled) }
      AsyncFunction("prepareService") { view: ArcorePoseView, disclosureAcknowledged: Boolean ->
        view.prepareService(disclosureAcknowledged)
      }
      AsyncFunction("start") { view: ArcorePoseView, exclusiveCameraLease: String ->
        view.start(exclusiveCameraLease)
      }
      AsyncFunction("reserve") { view: ArcorePoseView, ownerScope: String, requestId: String -> view.reserve(ownerScope, requestId) }
      AsyncFunction("startReserved") { view: ArcorePoseView, reservationId: String -> view.startReserved(reservationId) }
      AsyncFunction("stop") { view: ArcorePoseView -> view.stop("consumer-stop") }
      AsyncFunction("acknowledgePose") { view: ArcorePoseView, token: String -> view.acknowledgePose(token) }
      AsyncFunction("acknowledgeStatus") { view: ArcorePoseView, token: String -> view.acknowledgeStatus(token) }
      OnViewDestroys { view: ArcorePoseView -> view.dispose() }
    }
  }
}
