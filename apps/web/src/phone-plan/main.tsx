// The phone app's plan page (KAL-953 step 2): apps/web/phone-plan.html,
// built by vite.phone-plan.config.ts into dist-phone-plan/ and packed into
// the phone app (scripts/pack-phone-plan.mjs). It runs from file:// in the
// app's WebView with no server: see phone-plan-app.tsx.
import { createRoot } from "react-dom/client";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import "../app/globals.css";
import "../components/viewer/viewer-room.css";
// The View card's Paper and Thin PDF lines on the engine's pages.
import "../components/viewer/paper-overlays.css";
import "../components/viewer/thin-lines.css";
import "./phone-plan.css";
import { pdfjsAssetOptions } from "@/vendor/survey-viewer";
import { installInputKindTracker } from "@/lib/input-kind";
import { phonePlanBridge } from "./bridge";
import { PhonePlanApp, type PhonePlanEngine } from "./phone-plan-app";

const engine: PhonePlanEngine = {
  pdfjs: pdfjsLib as unknown as PhonePlanEngine["pdfjs"],
  assetOptions: (lib) => pdfjsAssetOptions(lib),
};

const bridge = phonePlanBridge();
window.addEventListener("error", (event) => {
  bridge.send("error", { message: String(event.message || "Script error"), fatal: false });
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  bridge.send("error", { message: reason instanceof Error ? reason.message : String(reason), fatal: false });
});

installInputKindTracker();
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<PhonePlanApp bridge={bridge} engine={engine} build={import.meta.env.VITE_PHONE_PLAN_BUILD ?? "dev"} />);
}
