import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import type { PlanSheet } from "@/lib/planLayout";
import { cacheEditedPage, cachedEditedPage, clearEditedPage, pageKey, validJpeg, versionKey } from "./editedPlanCache";
import { editor, trusted } from "./pdfEditorUrl";
import { openPdf, pageEdits, type DocumentScope } from "./pdfDocument";

type RenderJob = { input: string; key: string; version: string };

// Mounted for the current visible sheet only. Capture can show the regular
// plan raster immediately, without loading PDF.js for untouched pages.
export function SavedPdfPage({ scope, page, onReady, onFailure }: {
  scope: DocumentScope; page: PlanSheet;
  onReady: (uri?: string) => void; onFailure: () => void;
}) {
  const [job, setJob] = useState<RenderJob | null>(null);
  const callbacks = useRef({ onReady, onFailure });
  callbacks.current = { onReady, onFailure };
  const web = useRef<WebView<object>>(null);
  const active = useRef(false);
  const sent = useRef(false);
  const { userId, walkthroughId, floorId, assetId } = scope;
  const { pageIndex, sourcePageIndex = pageIndex } = page;
  useEffect(() => {
    let current = true;
    active.current = true;
    sent.current = false;
    async function load() {
      const target = { userId, walkthroughId, floorId, assetId };
      const key = await pageKey(target, { pageIndex, sourcePageIndex });
      if (!current) return;
      const cached = await cachedEditedPage(key).catch(() => null);
      if (!current) return;
      // With no signal the last confirmed bitmap still includes the edits.
      const rows = await pageEdits(target, pageIndex).catch(() => null);
      if (!current) return;
      if (!rows) {
        if (cached) callbacks.current.onReady(cached.uri);
        else callbacks.current.onFailure();
        return;
      }
      if (!rows.length) {
        callbacks.current.onReady();
        if (cached) await clearEditedPage(key).catch(() => {});
        return;
      }
      const version = await versionKey(rows);
      if (!current) return;
      if (cached?.version === version) {
        callbacks.current.onReady(cached.uri);
        return;
      }
      const { url, scope: pdf } = await openPdf(target);
      if (!current) return;
      const sheet = { walkthroughId, floorId, assetId, sourceAssetId: pdf.sourceAssetId, pageIndex, sourcePageIndex };
      const matching = rows.filter(row => row.source_asset_id === pdf.sourceAssetId);
      if (!matching.length) {
        callbacks.current.onReady();
        await clearEditedPage(key).catch(() => {});
        return;
      }
      setJob({ key, version, input: JSON.stringify({ sheet, url, rows: matching, previewOnly: true }) });
    }
    void load().catch(() => { if (current) callbacks.current.onFailure(); });
    return () => { current = false; active.current = false; };
  }, [userId, walkthroughId, floorId, assetId, pageIndex, sourcePageIndex]);

  function fail() {
    if (!active.current) return;
    setJob(null);
    callbacks.current.onFailure();
  }
  useEffect(() => {
    if (!job) return;
    const timeout = setTimeout(fail, 30000);
    return () => clearTimeout(timeout);
  }, [job]);

  if (!job) return null;
  return <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <WebView<object> ref={web} textZoom={100} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
      onShouldStartLoadWithRequest={request => trusted(request.url)}
      onHttpError={fail} onError={fail} onContentProcessDidTerminate={fail}
      onMessage={({ nativeEvent }) => {
        if (!active.current || !trusted(nativeEvent.url)) return;
        try {
          const message = JSON.parse(nativeEvent.data);
          if (message.ready && !sent.current) {
            sent.current = true;
            web.current?.injectJavaScript("window.openSheet(" + job.input + ");true;");
          } else if (sent.current && message.pageIndex === pageIndex && validJpeg(message.preview)) {
            setJob(null);
            callbacks.current.onReady(message.preview);
            void cacheEditedPage(job.key, job.version, message.preview, () => active.current).catch(() => {});
          } else if (message.error) fail();
        } catch { fail(); }
      }} />
  </View>;
}
