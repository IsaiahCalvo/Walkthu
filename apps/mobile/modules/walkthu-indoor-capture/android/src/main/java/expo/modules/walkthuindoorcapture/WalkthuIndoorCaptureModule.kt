package expo.modules.walkthuindoorcapture

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WalkthuIndoorCaptureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WalkthuIndoorCapture")
    Function("cameraHandoffProtocol") { "native-camerax-handoff-v1" }
    View(IndoorCaptureView::class) {
      Events("onCaptureStatus", "onFrame", "onImu", "onAuxiliary")
      Prop("active") { view: IndoorCaptureView, active: Boolean -> view.setActive(active) }
      Prop("outputProfile") { view: IndoorCaptureView, profile: String? -> view.setOutputProfile(profile) }
      OnViewDidUpdateProps { view: IndoorCaptureView -> view.didUpdateProps() }
      Prop("pixelsEnabled") { view: IndoorCaptureView, enabled: Boolean -> view.pixelsEnabled = enabled }
      AsyncFunction("acknowledgeFrame") { view: IndoorCaptureView, token: String -> view.acknowledgeFrame(token) }
      AsyncFunction("acknowledgeImu") { view: IndoorCaptureView, token: String -> view.acknowledgeImu(token) }
      AsyncFunction("acknowledgeAuxiliary") { view: IndoorCaptureView, token: String -> view.acknowledgeAuxiliary(token) }
      AsyncFunction("readElapsedRealtimeClock") { view: IndoorCaptureView -> view.readElapsedRealtimeClock() }
      OnViewDestroys { view: IndoorCaptureView -> view.dispose() }
    }
  }
}
