package expo.modules.walkthuindoorcapture

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WalkthuIndoorCaptureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WalkthuIndoorCapture")
    View(IndoorCaptureView::class) {
      Events("onCaptureStatus", "onFrame", "onImu")
      Prop("active") { view: IndoorCaptureView, active: Boolean -> view.setActive(active) }
      Prop("pixelsEnabled") { view: IndoorCaptureView, enabled: Boolean -> view.pixelsEnabled = enabled }
      AsyncFunction("acknowledgeFrame") { view: IndoorCaptureView, token: String -> view.acknowledgeFrame(token) }
      AsyncFunction("acknowledgeImu") { view: IndoorCaptureView, token: String -> view.acknowledgeImu(token) }
      OnViewDestroys { view: IndoorCaptureView -> view.dispose() }
    }
  }
}
