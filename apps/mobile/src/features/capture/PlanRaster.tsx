import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, PixelRatio, Platform, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { WebView } from "react-native-webview";
import { editor, trusted } from "./pdfEditorUrl";
import { openPdf, pageEdits, type DocumentScope } from "./pdfDocument";
import { validJpeg } from "./editedPlanCache";
import { turnPoint } from "@/lib/planLayout";
import { coversView, detailRegion, requestedDetail, rasterLayout, restDetail, type Detail, type PlanTransform } from "./planDetail";
import { DARK_PAGES_FILTER, DARK_PAGES_IOS, type ThinLinesLevel } from "./pageLook";

type Size = { width: number; height: number };
type Props = {
  uri: string; frame: Size; box: Size; source: Size; rotation: number;
  transform: SharedValue<PlanTransform>; scope?: DocumentScope;
  pageIndex: number; sourceIndex: number;
  /** A page of the column that is not the one in use: its picture is drawn at screen density only, and never asks for sharper detail. */
  lite?: boolean;
  /** Survey's Dark pages: the picture only, light on dark (pageLook.ts). */
  dark?: boolean;
  /** Survey's Thin PDF lines: the PDF host thickens faint lines in the pictures it draws. */
  thinLines?: ThinLinesLevel;
};

// Keep the image outside the scaled annotation view. iOS otherwise shrinks
// the bitmap to fit the page before zooming that entire layer back up.
type Placement = Pick<Props, "transform" | "rotation" | "frame">;
function Raster({ uri, frame, source, transform, rotation, region, lite, dark, onLoad, onError }: Placement & {
  uri: string; source: Size; region?: Detail; lite?: boolean; dark?: boolean; onLoad?: () => void; onError?: () => void;
}) {
  const size = region ? { width: region.width * frame.width, height: region.height * frame.height } : frame;
  const density = PixelRatio.get();
  const full = rasterLayout(size, source, density);
  // Several pages of the column draw at once: each holds no more than its
  // size on screen at fit width, so memory stays near one page's.
  const ratio = lite ? Math.min(full.width / Math.max(1, size.width), Math.max(1, density)) : 0;
  const { width, height, scale } = lite ? { width: size.width * ratio, height: size.height * ratio, scale: 1 / ratio } : full;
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
  const box = { position: "absolute", left: 0, top: 0, width, height, transformOrigin: "top left" } as const;
  if (dark && Platform.OS === "ios") return <DarkRaster uri={uri} box={box} placement={placement} onLoad={onLoad} onError={onError} />;
  // Android draws Survey's filter itself, as one colour matrix on the picture.
  return <Animated.Image pointerEvents="none" source={{ uri }} onLoad={onLoad} onError={onError} resizeMode="stretch" fadeDuration={0}
    style={[box, dark && { filter: DARK_PAGES_FILTER }, placement]} />;
}

/**
 * Dark pages on iOS, which has no invert filter for a view: the picture turned
 * half way round the colour wheel, then two flat layers the GPU blends over
 * it, multiply 0.8 and difference 0.9 (DARK_PAGES_IOS). No copy of the
 * picture is made. The layers wait for the picture: over an empty box they
 * would darken whatever is under it, such as the picture this one replaces.
 */
function DarkRaster({ uri, box, placement, onLoad, onError }: {
  uri: string; box: object; placement: object; onLoad?: () => void; onError?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  return <Animated.View pointerEvents="none" style={[box, placement]}>
    <View style={[StyleSheet.absoluteFill, { filter: DARK_PAGES_IOS.filter }]}>
      <Image source={{ uri }} resizeMode="stretch" style={StyleSheet.absoluteFill}
        onLoad={() => { setLoaded(true); onLoad?.(); }} onError={onError} />
    </View>
    {loaded ? DARK_PAGES_IOS.layers.map(layer => <View key={layer.blend}
      style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, mixBlendMode: layer.blend }]} />) : null}
  </Animated.View>;
}

export function PlanRaster({ uri, frame, source, transform, box, rotation, scope, pageIndex, sourceIndex, lite, dark = false, thinLines = "off" }: Props) {
  const [view, setView] = useState<PlanTransform | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastRequest = useRef(-Infinity);
  const settle = useCallback((next: PlanTransform) => {
    clearTimeout(timer.current);
    // A continuous pan must not postpone every crop until the finger lifts.
    const publish = () => {
      lastRequest.current = Date.now();
      setView(next);
    };
    const remaining = lastRequest.current + 220 - Date.now();
    if (remaining <= 0) publish();
    else timer.current = setTimeout(publish, Math.min(70, remaining));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useAnimatedReaction(() => lite ? null : transform.value, (next, previous) => {
    if (next && (next.scale !== previous?.scale || next.x !== previous.x || next.y !== previous.y)) scheduleOnRN(settle, next);
  }, [lite]);
  const { width, height } = frame;
  const detail = useMemo(() => {
    const density = PixelRatio.get();
    const frameSize = { width, height };
    const thin = thinLines !== "off";
    const region = view && detailRegion(view, frameSize, box, rotation, density);
    if (region) return requestedDetail(region, frameSize, source, density, thin);
    return view ? restDetail(view, frameSize, source, density, thin) : null;
  }, [view, width, height, box, rotation, source, thinLines]);
  // A new Thin PDF lines level asks the PDF host again from the start: every
  // picture it drew so far was thickened (or not) at the old level.
  const key = useMemo(() => JSON.stringify([scope?.userId, scope?.walkthroughId, scope?.floorId,
    scope?.assetId, pageIndex, sourceIndex, uri, thinLines]),
  [scope?.userId, scope?.walkthroughId, scope?.floorId, scope?.assetId, pageIndex, sourceIndex, uri, thinLines]);
  // A page that becomes the one in use (or stops being it) changes how dense
  // its picture is drawn, and Dark pages changes how it is drawn. Keep the
  // picture it had, the same native view, under the new one until the new
  // one has decoded, so the page never blanks.
  const mode = rasterMode(Boolean(lite), dark);
  const [layers, setLayers] = useState<{ mode: RasterMode; held: RasterMode | null }>({ mode, held: null });
  if (layers.mode !== mode) setLayers({ mode, held: layers.held === mode ? null : layers.mode });
  const drop = useCallback(() => setLayers(current => current.held ? { mode: current.mode, held: null } : current), []);
  return <>
    {layers.held && layers.held !== mode ? <Raster key={layers.held} rotation={rotation} transform={transform} uri={uri}
      frame={frame} source={source} lite={layers.held.startsWith("lite")} dark={layers.held.endsWith("dark")} /> : null}
    <Raster key={mode} rotation={rotation} transform={transform} uri={uri} frame={frame} source={source} lite={lite} dark={dark}
      onLoad={layers.held ? drop : undefined} onError={layers.held ? drop : undefined} />
    {scope && !lite && detail && <PdfDetail key={key} dark={dark} thinLines={thinLines}
      transform={transform} rotation={rotation} scope={scope} pageIndex={pageIndex} sourceIndex={sourceIndex} frame={frame} source={source} detail={detail} />}
  </>;
}

type RasterMode = "lite" | "full" | "lite-dark" | "full-dark";
function rasterMode(lite: boolean, dark: boolean): RasterMode {
  return `${lite ? "lite" : "full"}${dark ? "-dark" : ""}` as RasterMode;
}

function validDetailImage(data: unknown): data is string {
  return validJpeg(data) || (typeof data === "string" && data.length <= 4 * 1024 * 1024 &&
    data.startsWith("data:image/png;base64,iVBORw0KGgo"));
}

type Tile = { uri: string; detail: Detail; source: Size };

// Keep the offline raster on screen while a single PDF.js instance renders
// just the visible area. Only one request may own its canvas at a time.
function PdfDetail({ scope, pageIndex, sourceIndex, detail, frame, source, transform, rotation, dark, thinLines }: Placement & {
  scope: DocumentScope; pageIndex: number; sourceIndex: number; detail: Detail; source: Size;
  dark: boolean; thinLines: ThinLinesLevel;
}) {
  const [tile, setTile] = useState<Tile | null>(null);
  const [pending, setPending] = useState<Tile | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [input, setInput] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const web = useRef<WebView<object>>(null);
  const { userId, walkthroughId, floorId, assetId } = scope;
  // A transient offline response or reclaimed WebKit process used to
  // permanently disable sharp zoom until the user zoomed all the way out.
  useEffect(() => {
    if (!failed || attempt >= 2) return;
    const retry = setTimeout(() => {
      setReady(false);
      setInput(null);
      setBusy(null);
      setPending(null);
      setFailed(false);
      setAttempt(n => n + 1);
    }, attempt ? 3000 : 600);
    return () => clearTimeout(retry);
  }, [failed, attempt]);
  useEffect(() => {
    let live = true;
    const target = { userId, walkthroughId, floorId, assetId };
    void Promise.all([openPdf(target), pageEdits(target, pageIndex)]).then(([{ url, scope: pdf }, edits]) => {
      if (!live) return;
      const rows = edits.filter(row => row.source_asset_id === pdf.sourceAssetId);
      const sheet = { walkthroughId, floorId, assetId, sourceAssetId: pdf.sourceAssetId, pageIndex, sourcePageIndex: sourceIndex };
      setInput(JSON.stringify({ sheet, url, rows, previewOnly: true, liveDetail: true,
        ...(thinLines !== "off" && { thinLines }) }));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [userId, walkthroughId, floorId, assetId, pageIndex, sourceIndex, attempt, thinLines]);
  useEffect(() => {
    if (!ready || !input || failed || busy || pending || !web.current) return;
    if (tile && coversView(tile.detail, detail, frame, PixelRatio.get())) return;
    web.current.injectJavaScript("window.openSheet({..."+input+",detail:"+JSON.stringify(detail)+"});true;");
    setBusy(detail);
  }, [ready, input, failed, busy, tile, detail, pending, frame]);
  useEffect(() => {
    if (failed || (ready && input && !busy && !pending)) return;
    const timeout = setTimeout(() => setFailed(true), 30000);
    return () => clearTimeout(timeout);
  }, [input, failed, ready, busy, pending]);

  const fail = () => setFailed(true);
  return <>
    {/* Keep the current sharp image mounted until its successor has decoded.
        A stable key promotes the loaded native view without decoding twice. */}
    {[tile, failed ? null : pending].map(image => image && <Raster
      key={JSON.stringify([image.detail, dark])} uri={image.uri} source={image.source} region={image.detail} dark={dark}
      onLoad={image === pending ? () => { setTile(image); setPending(null); } : undefined}
      onError={image === pending ? fail : undefined}
      frame={frame} rotation={rotation} transform={transform} />)}
    {!failed && <View key={attempt} pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object> ref={web} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
        onShouldStartLoadWithRequest={request => trusted(request.url)}
        onHttpError={fail} onError={fail} onContentProcessDidTerminate={fail}
        onMessage={({ nativeEvent }) => {
          if (!trusted(nativeEvent.url)) return;
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message.ready) { setReady(true); return; }
            if (!busy || message.pageIndex !== pageIndex || !validDetailImage(message.preview)) return fail();
            // Older hosts return a full-page preview. Never stretch it into a crop.
            if (!message.detail || !Number.isFinite(message.detail.aspect)
              || ![message.detail.width, message.detail.height].every(n => Number.isInteger(n) && n > 0 && n <= 3072)
              || Math.abs(message.detail.aspect / (source.width / source.height) - 1) > 0.01) return fail();
            setPending({ uri: message.preview, detail: busy, source: message.detail });
            setBusy(null);
          } catch { fail(); }
        }} />
    </View>}
  </>;
}
