import { createPdfFirstPagePreview } from "./lib/pdf-first-page-preview";

const bridge = window as Window & {
  ReactNativeWebView?: { postMessage(message: string): void };
  renderPlanPreview?: (base64: string) => Promise<void>;
};

bridge.renderPlanPreview = async (base64) => {
  try {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const file = new File([bytes], "plan.pdf", { type: "application/pdf" });
    const { blob } = await createPdfFirstPagePreview(file);
    const jpeg = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < jpeg.length; offset += 8192) {
      binary += String.fromCharCode(...jpeg.subarray(offset, offset + 8192));
    }
    bridge.ReactNativeWebView?.postMessage(JSON.stringify({ preview: btoa(binary) }));
  } catch {
    bridge.ReactNativeWebView?.postMessage(JSON.stringify({ error: "Couldn’t open the PDF." }));
  }
};
bridge.ReactNativeWebView?.postMessage(JSON.stringify({ ready: true }));
