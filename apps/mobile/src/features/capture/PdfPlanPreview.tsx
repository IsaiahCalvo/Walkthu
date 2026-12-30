import { View } from "react-native";
import { useEffect, useRef } from "react";
import { WebView } from "react-native-webview";
import { mobileAppUrl } from "@/lib/env";
import { createPdfPreviewCompletion } from "./pdfPreviewCompletion";
import type { SelectedPlan } from "./planUpload";

export function PdfPlanPreview({ plan, onReady, onError }: {
  plan: SelectedPlan;
  onReady: (preview: string) => void;
  onError: () => void;
}) {
  const web = useRef<WebView<object>>(null);
  const submitted = useRef(false);
  const source = new URL("/mobile-plan-preview.html", mobileAppUrl()).href;
  const canonical = source.replace(/\.html$/, "");
  const isPreview = (uri: string) => uri === source || uri === canonical;
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };
  const completion = useRef<ReturnType<typeof createPdfPreviewCompletion> | null>(null);
  useEffect(() => {
    submitted.current = false;
    const attempt = createPdfPreviewCompletion(
      (preview) => callbacks.current.onReady(preview),
      () => callbacks.current.onError(),
    );
    completion.current = attempt;
    return () => {
      attempt.cancel();
      completion.current = null;
    };
  }, [plan]);

  function reportError() {
    completion.current?.error();
  }

  return <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <WebView<object> ref={web} textZoom={100} source={{ uri: source }} originWhitelist={[new URL(source).origin]}
      onShouldStartLoadWithRequest={(request) => isPreview(request.url)}
      onError={reportError} onHttpError={reportError} onMessage={({ nativeEvent }) => {
        const attempt = completion.current;
        if (!attempt || !isPreview(nativeEvent.url)) return;
        try {
          const result = JSON.parse(nativeEvent.data);
          if (result.ready && !submitted.current) {
            submitted.current = true;
            void plan.file.base64().then((bytes) => {
              web.current?.injectJavaScript(`window.renderPlanPreview(${JSON.stringify(bytes)}); true;`);
            }).catch(attempt.error);
          } else if (typeof result.preview === "string") {
            attempt.ready(result.preview);
          } else if (result.error) {
            attempt.error();
          }
        } catch {
          attempt.error();
        }
      }} />
  </View>;
}
