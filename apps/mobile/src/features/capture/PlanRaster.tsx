import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, PixelRatio, View } from "react-native";
import { type SharedValue, useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { WebView } from "react-native-webview";
import { editor, trusted } from "./pdfEditorUrl";
import { openPdf, pageEdits, type DocumentScope } from "./pdfDocument";
import { validJpeg } from "./editedPlanCache";
import { detailRegion, rasterLayout, type Detail, type PlanTransform } from "./planDetail";

type Size = { width: number; height: number };
type Props = {
  uri: string; frame: Size; box: Size; source: Size; rotation: number;
  transform: SharedValue<PlanTransform>; scope?: DocumentScope;
  pageIndex: number; sourceIndex: number;
};

function Raster({ uri, frame, source, left = 0, top = 0 }: {
  uri: string; frame: Size; source: Size; left?: number; top?: number;
}) {
  const { width, height, scale } = rasterLayout(frame, source, PixelRatio.get());
  return <Image pointerEvents="none" source={{ uri }} resizeMode="stretch" fadeDuration={0}
    style={{ position: "absolute", left, top, width, height, transformOrigin: "top left", transform: [{ scale }] }} />;
}

export function PlanRaster({ uri, frame, source, transform, box, rotation, scope, pageIndex, sourceIndex }: Props) {
  const [view, setView] = useState<PlanTransform | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settle = useCallback((next: PlanTransform) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setView(next), 160);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useAnimatedReaction(() => transform.value, (next, previous) => {
    if (next.scale !== previous?.scale || next.x !== previous.x || next.y !== previous.y) scheduleOnRN(settle, next);
  });
  const { width, height } = frame;
  const detail = useMemo(() => view && detailRegion(view, { width, height }, box, rotation, PixelRatio.get()),
    [view, width, height, box, rotation]);
  return <>
    <Raster uri={uri} frame={frame} source={source} />
    {scope && detail && detail.pixels > source.width && <PdfDetail
      key={JSON.stringify([scope.userId, scope.walkthroughId, scope.floorId, scope.assetId, pageIndex, sourceIndex, uri])}
      scope={scope} pageIndex={pageIndex} sourceIndex={sourceIndex} frame={frame} source={source} detail={detail} />}
  </>;
}

type Tile = { uri: string; detail: Detail; source: Size };

// Keep the offline raster on screen while a single PDF.js instance renders
// just the visible area. Only one request may own its canvas at a time.
function PdfDetail({ scope, pageIndex, sourceIndex, detail, frame, source }: {
  scope: DocumentScope; pageIndex: number; sourceIndex: number; detail: Detail; frame: Size; source: Size;
}) {
  const [tile, setTile] = useState<Tile | null>(null);
  const [input, setInput] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const web = useRef<WebView<object>>(null);
  const { userId, walkthroughId, floorId, assetId } = scope;
  useEffect(() => {
    let live = true;
    const target = { userId, walkthroughId, floorId, assetId };
    void openPdf(target).then(async ({ url, scope: pdf }) => {
      if (!live) return;
      const rows = await pageEdits(pdf, pageIndex);
      const sheet = { walkthroughId, floorId, assetId, sourceAssetId: pdf.sourceAssetId, pageIndex, sourcePageIndex: sourceIndex };
      if (live) setInput(JSON.stringify({ sheet, url, rows, previewOnly: true }));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [userId, walkthroughId, floorId, assetId, pageIndex, sourceIndex]);
  useEffect(() => {
    if (!ready || !input || failed || busy || !web.current || (tile && JSON.stringify(tile.detail) === JSON.stringify(detail))) return;
    web.current.injectJavaScript("window.openSheet({..."+input+",detail:"+JSON.stringify(detail)+"});true;");
    setBusy(detail);
  }, [ready, input, failed, busy, tile, detail]);
  useEffect(() => {
    if (!input || failed || (ready && !busy)) return;
    const timeout = setTimeout(() => setFailed(true), 30000);
    return () => clearTimeout(timeout);
  }, [input, failed, ready, busy]);
  if (!input || failed) return null;
  const fail = () => setFailed(true);
  return <>
    {tile && <Raster uri={tile.uri} source={tile.source} left={tile.detail.left * frame.width} top={tile.detail.top * frame.height}
      frame={{ width: tile.detail.width * frame.width, height: tile.detail.height * frame.height }} />}
    <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object> ref={web} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
        onShouldStartLoadWithRequest={request => trusted(request.url)}
        onHttpError={fail} onError={fail} onContentProcessDidTerminate={fail}
        onMessage={({ nativeEvent }) => {
          if (!trusted(nativeEvent.url)) return;
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message.ready) { setReady(true); return; }
            if (!busy || message.pageIndex !== pageIndex || !validJpeg(message.preview)) return fail();
            // Older hosts return a full-page preview. Never stretch it into a crop.
            if (!message.detail || !Number.isFinite(message.detail.aspect)
              || ![message.detail.width, message.detail.height].every(n => Number.isInteger(n) && n > 0 && n <= 3072)
              || Math.abs(message.detail.aspect / (source.width / source.height) - 1) > 0.01) return fail();
            setTile({ uri: message.preview, detail: busy, source: message.detail });
            setBusy(null);
          } catch { fail(); }
        }} />
    </View>
  </>;
}
