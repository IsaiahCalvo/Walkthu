import { useEffect, useRef } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { openPdf, type DocumentScope } from "./pdfDocument";
import { editor, trusted } from "./pdfEditorUrl";
import { paperDimensions, type PaperSize } from "./pageMeasure";

// Ask the existing PDF.js bridge for the actual paper size. A JPEG's
// dimensions describe a thumbnail, never the scale of the drawing.
export function MeasurePageSize({ scope, pageIndex, sourcePageIndex, onResult }: {
  scope: DocumentScope;
  pageIndex: number;
  sourcePageIndex: number;
  onResult: (size: PaperSize | null) => void;
}) {
  const web = useRef<WebView<object>>(null);
  const live = useRef(true);
  const sent = useRef(false);
  const result = useRef(onResult);
  result.current = onResult;
  function finish(size: PaperSize | null = null) {
    if (!live.current) return;
    live.current = false;
    result.current(size);
  }
  useEffect(() => {
    live.current = true;
    const timeout = setTimeout(() => finish(), 30000);
    return () => { live.current = false; clearTimeout(timeout); };
  }, []);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
    <WebView<object> ref={web} textZoom={100} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
      onShouldStartLoadWithRequest={request => trusted(request.url)}
      onError={() => finish()} onHttpError={() => finish()} onContentProcessDidTerminate={() => finish()}
      onMessage={({ nativeEvent }) => {
        if (!live.current || !trusted(nativeEvent.url)) return;
        try {
          const message = JSON.parse(nativeEvent.data);
          if (message.ready && !sent.current) {
            // An older deployed bridge would render the whole sheet instead.
            if (message.sizeOnly !== true) return finish();
            sent.current = true;
            void openPdf(scope).then(({ url, scope: pdf }) => {
              if (!live.current) return;
              const sheet = { ...pdf, pageIndex, sourcePageIndex };
              const input = JSON.stringify({ url, sheet, rows: [], sizeOnly: true });
              web.current?.injectJavaScript("window.openSheet(" + input + ");true;");
            }).catch(() => finish());
          } else if (message.error) finish();
          else if (sent.current && message.pageIndex === pageIndex && message.sourcePageIndex === sourcePageIndex) {
            finish(paperDimensions(message.widthPt, message.heightPt));
          }
        } catch { finish(); }
      }} />
  </View>;
}
