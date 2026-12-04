import { View } from "react-native";
import { useEffect, useRef } from "react";
import { WebView } from "react-native-webview";
import { mobileAppUrl } from "@/lib/env";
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
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  useEffect(() => {
    const timer = setTimeout(() => onErrorRef.current(), 30000);
    return () => clearTimeout(timer);
  }, []);
  return <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <WebView<object> ref={web} source={{ uri: source }} originWhitelist={[new URL(source).origin]}
      onShouldStartLoadWithRequest={(request) => isPreview(request.url)}
      onError={onError} onHttpError={onError} onMessage={({ nativeEvent }) => {
        if (!isPreview(nativeEvent.url)) return;
        try {
          const result = JSON.parse(nativeEvent.data);
          if (result.ready && !submitted.current) {
            submitted.current = true;
            void plan.file.base64().then((bytes) => {
              web.current?.injectJavaScript(`window.renderPlanPreview(${JSON.stringify(bytes)}); true;`);
            }).catch(onError);
          } else if (typeof result.preview === "string") {
            onReady(result.preview);
          } else if (result.error) {
            onError();
          }
        } catch {
          onError();
        }
      }} />
  </View>;
}
