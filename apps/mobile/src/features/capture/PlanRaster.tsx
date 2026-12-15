import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PixelRatio, View } from "react-native";
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { WebView } from "react-native-webview";
import { editor, trusted } from "./pdfEditorUrl";
import { openPdf, pageEdits, type DocumentScope } from "./pdfDocument";
import { validJpeg } from "./editedPlanCache";
import { turnPoint } from "@/lib/planLayout";
import { detailRegion, rasterLayout, type Detail, type PlanTransform } from "./planDetail";

type Size = { width: number; height: number };
type Props = {
  uri: string; frame: Size; box: Size; source: Size; rotation: number;
  transform: SharedValue<PlanTransform>; scope?: DocumentScope;
  pageIndex: number; sourceIndex: number;
};

// Keep the image outside the scaled annotation view. iOS otherwise shrinks
// the bitmap to fit the page before zooming that entire layer back up.
type Placement = Pick<Props, "transform" | "rotation" | "frame">;
function Raster({ uri, frame, source, transform, rotation, region }: Placement & {
  uri: string; source: Size; region?: Detail;
}) {
  const size = region ? { width: region.width * frame.width, height: region.height * frame.height } : frame;
  const { width, height, scale } = rasterLayout(size, source, PixelRatio.get());
  const origin = turnPoint(region?.left ?? 0, region?.top ?? 0, rotation);
  const turned = rotation === 90 || rotation === 270;
  const left = origin.x * (turned ? frame.height : frame.width);
  const top = origin.y * (turned ? frame.width : frame.height);
  const placement = useAnimatedStyle(() => {
    const view = transform.value;
    return { transform: [
      { translateX: view.x + left * view.scale }, { translateY: view.y + top * view.scale },
      { rotate: `${rotation}deg` as const }, { scale: scale * view.scale },
    ] };
  });
  return <Animated.Image pointerEvents="none" source={{ uri }} resizeMode="stretch" fadeDuration={0}
    style={[{ position: "absolute", left: 0, top: 0, width, height, transformOrigin: "top left" }, placement]} />;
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
    <Raster rotation={rotation} transform={transform} uri={uri} frame={frame} source={source} />
    {scope && detail && detail.pixels > source.width && <PdfDetail
      key={JSON.stringify([scope.userId, scope.walkthroughId, scope.floorId, scope.assetId, pageIndex, sourceIndex, uri])}
      transform={transform} rotation={rotation} scope={scope} pageIndex={pageIndex} sourceIndex={sourceIndex} frame={frame} source={source} detail={detail} />}
  </>;
}

type Tile = { uri: string; detail: Detail; source: Size };

// Keep the offline raster on screen while a single PDF.js instance renders
// just the visible area. Only one request may own its canvas at a time.
function PdfDetail({ scope, pageIndex, sourceIndex, detail, frame, source, transform, rotation }: Placement & {
  scope: DocumentScope; pageIndex: number; sourceIndex: number; detail: Detail; source: Size;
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
    {tile && <Raster uri={tile.uri} source={tile.source} region={tile.detail}
      frame={frame} rotation={rotation} transform={transform} />}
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
