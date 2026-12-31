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

/**
 * Thin PDF lines on pages other than the crop being zoomed: a whole page the
 * running PDF host draws, thickened, when it has nothing else to do (KAL-951).
 * `pixels` is the page's width at fit on this screen; `stamp` names the saved
 * picture it stands for, so an edit that refreshes the page drops it.
 */
export type ThinPageRequest = { pageIndex: number; sourceIndex: number; pixels: number; stamp: string; aspect: number };
export type ThinPicture = ThinPageRequest & { id: number; uri: string; source: Size; level: ThinLinesLevel };

type Props = {
  uri: string; frame: Size; box: Size; source: Size; rotation: number;
  transform: SharedValue<PlanTransform>; scope?: DocumentScope;
  pageIndex: number; sourceIndex: number;
  /** A page of the column that is not the one in use: its picture is drawn at screen density only, and never asks for sharper detail. */
  lite?: boolean;
  /**
   * Survey's Dark pages: the picture only, light on dark (pageLook.ts). On
   * iOS each picture builds the look itself (DarkRaster); on Android the
   * column's pictures share one filtered layer (ColumnPictures), so here the
   * prop changes nothing and a toggle redraws no picture.
   */
  dark?: boolean;
  /** Survey's Thin PDF lines: the PDF host thickens faint lines in the pictures it draws. */
  thinLines?: ThinLinesLevel;
  /** This page drawn whole with Thin PDF lines (PlanView keeps them), over the saved picture. */
  thick?: ThinPicture;
  /** Pages for this page's running PDF host to draw whole with Thin PDF lines, nearest first. */
  thinPages?: readonly ThinPageRequest[];
  /** A page the host drew for `thinPages`. With it, the page at rest comes from `thick`, not a rest crop. */
  onThinPage?: (picture: ThinPicture) => void;
  /**
   * True while a pinch is live or its settle runs (PlanView): no new detail
   * is asked for, and the one on screen stays. The view at the end is asked
   * for at once (Survey's DetailTile: no raster while a touch pinch is live,
   * the visible tile is kept, and it re-sharpens once, on release).
   */
  hold?: SharedValue<boolean>;
};

/** Whether each picture draws Dark pages itself: iOS only (see Props.dark). */
export function darkPerPicture() {
  return Platform.OS === "ios";
}

let pictureIds = 0;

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
  // A new picture is a new DarkRaster, so its layers wait for it afresh.
  if (dark) return <DarkRaster key={uri} uri={uri} box={box} placement={placement} onLoad={onLoad} onError={onError} />;
  return <Animated.Image pointerEvents="none" source={{ uri }} onLoad={onLoad} onError={onError} resizeMode="stretch" fadeDuration={0}
    style={[box, placement]} />;
}

/**
 * Dark pages on iOS, which has no invert filter for a view: the picture turned
 * half way round the colour wheel, then two flat layers the GPU blends over
 * it, multiply 0.8 and difference 0.9 (DARK_PAGES_IOS). No copy of the
 * picture is made. Nothing shows till the picture has decoded, then the
 * picture and both layers appear in the same commit: the turned picture alone
 * would flash light for a frame, and the layers over an empty box would
 * darken whatever is under it, such as the picture this one replaces.
 */
function DarkRaster({ uri, box, placement, onLoad, onError }: {
  uri: string; box: object; placement: object; onLoad?: () => void; onError?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  return <Animated.View pointerEvents="none" style={[box, placement]}>
    <View style={[StyleSheet.absoluteFill, { filter: DARK_PAGES_IOS.filter, opacity: loaded ? 1 : 0 }]}>
      <Image source={{ uri }} resizeMode="stretch" style={StyleSheet.absoluteFill}
        onLoad={() => { setLoaded(true); onLoad?.(); }} onError={onError} />
    </View>
    {loaded ? DARK_PAGES_IOS.layers.map(layer => <View key={layer.blend}
      style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, mixBlendMode: layer.blend }]} />) : null}
  </Animated.View>;
}

/**
 * A picture that may be replaced (a new Thin PDF lines picture, or Dark pages
 * toggled on iOS): the one it had stays under the new one until that one has
 * decoded, so the page never drops to the saved picture for a frame. Gone
 * (`picture` undefined), it goes at once: the saved picture is under it.
 */
function ThickRaster({ picture, dark, ...placement }: Placement & { picture?: ThinPicture; dark: boolean }) {
  type Shown = { key: string; picture: ThinPicture; dark: boolean };
  const wanted: Shown | null = picture ? { key: `${picture.id}:${dark}`, picture, dark } : null;
  const [state, setState] = useState<{ current: Shown | null; loaded: boolean; held: Shown | null }>(
    { current: wanted, loaded: false, held: null });
  if (state.current?.key !== wanted?.key) {
    if (!wanted) setState({ current: null, loaded: false, held: null });
    // Back to the picture still held: it is on screen already, decoded.
    else if (state.held?.key === wanted.key) setState({ current: wanted, loaded: true, held: null });
    else setState({ current: wanted, loaded: false, held: state.loaded ? state.current : state.held });
  }
  const loaded = useCallback(() => setState(current => ({ ...current, loaded: true, held: null })), []);
  return <>
    {[state.held, state.current].map(entry => entry && <Raster key={entry.key}
      uri={entry.picture.uri} source={entry.picture.source} dark={entry.dark} {...placement}
      onLoad={entry === state.current ? loaded : undefined} onError={entry === state.current ? loaded : undefined} />)}
  </>;
}

export function PlanRaster({ uri, frame, source, transform, box, rotation, scope, pageIndex, sourceIndex, lite, dark = false,
  thinLines = "off", thick, thinPages, onThinPage, hold }: Props) {
  const ownDark = dark && darkPerPicture();
  const [view, setView] = useState<PlanTransform | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastRequest = useRef(-Infinity);
  const settle = useCallback((next: PlanTransform, released = false) => {
    clearTimeout(timer.current);
    // A continuous pan must not postpone every crop until the finger lifts.
    const publish = () => {
      lastRequest.current = Date.now();
      setView(next);
    };
    const remaining = lastRequest.current + 220 - Date.now();
    if (released || remaining <= 0) publish();
    else timer.current = setTimeout(publish, Math.min(70, remaining));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Only a change crosses to the JS thread, and nothing while held: a pinch
  // frame is one UI-thread write, with no JS work behind it.
  useAnimatedReaction(() => lite || hold?.value ? null : transform.value, (next, previous) => {
    if (!next) return;
    if (!previous) scheduleOnRN(settle, next, true);
    else if (next.scale !== previous.scale || next.x !== previous.x || next.y !== previous.y) scheduleOnRN(settle, next, false);
  }, [lite, hold]);
  const { width, height } = frame;
  const thin = thinLines !== "off";
  // With a parent keeping whole-page pictures (onThinPage), the page at rest
  // is `thick`, so the host is never asked for a rest crop for Thin lines.
  const restThin = thin && !onThinPage;
  const detail = useMemo(() => {
    const density = PixelRatio.get();
    const frameSize = { width, height };
    const region = view && detailRegion(view, frameSize, box, rotation, density);
    if (region) return requestedDetail(region, frameSize, source, density, thin);
    return view ? restDetail(view, frameSize, source, density, restThin) : null;
  }, [view, width, height, box, rotation, source, thin, restThin]);
  // The PDF host stays up across Thin PDF lines levels: each request carries
  // the level, and the pictures drawn at the old one stay till new ones come.
  const key = useMemo(() => JSON.stringify([scope?.userId, scope?.walkthroughId, scope?.floorId,
    scope?.assetId, pageIndex, sourceIndex, uri]),
  [scope?.userId, scope?.walkthroughId, scope?.floorId, scope?.assetId, pageIndex, sourceIndex, uri]);
  // A page that becomes the one in use (or stops being it) changes how dense
  // its picture is drawn, and Dark pages on iOS changes how it is drawn. Keep
  // the picture it had, the same native view, under the new one until the new
  // one has decoded, so the page never blanks.
  const mode = rasterMode(Boolean(lite), ownDark);
  const [layers, setLayers] = useState<{ mode: RasterMode; held: RasterMode | null }>({ mode, held: null });
  if (layers.mode !== mode) setLayers({ mode, held: layers.held === mode ? null : layers.mode });
  const drop = useCallback(() => setLayers(current => current.held ? { mode: current.mode, held: null } : current), []);
  // With Thin PDF lines on, the host stays up even with nothing to draw, so a
  // new level goes to it by message rather than by loading it again.
  const host = scope && !lite && (detail || thin);
  return <>
    {layers.held && layers.held !== mode ? <Raster key={layers.held} rotation={rotation} transform={transform} uri={uri}
      frame={frame} source={source} lite={layers.held.startsWith("lite")} dark={layers.held.endsWith("dark")} /> : null}
    <Raster key={mode} rotation={rotation} transform={transform} uri={uri} frame={frame} source={source} lite={lite} dark={ownDark}
      onLoad={layers.held ? drop : undefined} onError={layers.held ? drop : undefined} />
    <ThickRaster picture={thin && thick?.pageIndex === pageIndex ? thick : undefined} dark={ownDark}
      transform={transform} rotation={rotation} frame={frame} />
    {host ? <PdfDetail key={key} dark={ownDark} thinLines={thinLines} thinPages={thin ? thinPages : undefined} onThinPage={onThinPage}
      transform={transform} rotation={rotation} scope={scope} pageIndex={pageIndex} sourceIndex={sourceIndex} frame={frame} source={source}
      detail={detail} /> : null}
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

type Tile = { id: number; uri: string; detail: Detail; source: Size; level: ThinLinesLevel };
type Request = { detail: Detail; level: ThinLinesLevel; page?: ThinPageRequest };
type Rows = Record<string, unknown>[];
const WHOLE_PAGE = { left: 0, top: 0, width: 1, height: 1 } as const;

/** The reply's picture size, if it is a crop of the asked page's shape (older hosts send a full-page preview). */
function replySize(detail: unknown, aspect: number): Size | null {
  const reply = detail as { width?: unknown; height?: unknown; aspect?: unknown } | null;
  if (!reply || typeof reply.aspect !== "number" || !Number.isFinite(reply.aspect)) return null;
  const { width, height } = reply;
  if (![width, height].every(n => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 3072)) return null;
  if (!(aspect > 0) || Math.abs(reply.aspect / aspect - 1) > 0.01) return null;
  return { width: width as number, height: height as number };
}

// Keep the offline raster on screen while a single PDF.js instance renders
// just the visible area. Only one request may own its canvas at a time.
// With Thin PDF lines, the same host draws whole pages (`thinPages`) when the
// view needs nothing, each at its level: a new level is sent with the next
// request, never by reloading the host.
function PdfDetail({ scope, pageIndex, sourceIndex, detail, frame, source, transform, rotation, dark, thinLines, thinPages, onThinPage }:
Placement & {
  scope: DocumentScope; pageIndex: number; sourceIndex: number; detail: Detail | null; source: Size;
  dark: boolean; thinLines: ThinLinesLevel; thinPages?: readonly ThinPageRequest[]; onThinPage?: (picture: ThinPicture) => void;
}) {
  const [tile, setTile] = useState<Tile | null>(null);
  const [pending, setPending] = useState<Tile | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [doc, setDoc] = useState<{ url: string; sourceAssetId: string; rows: Rows } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<Request | null>(null);
  const [failed, setFailed] = useState(false);
  // Edits of the other pages the host draws whole, fetched as each is asked for.
  const [pageRows, setPageRows] = useState<Readonly<Record<number, Rows | null>>>({});
  const tried = useRef(new Set<string>());
  const [, retried] = useState(0);
  const web = useRef<WebView<object>>(null);
  const { userId, walkthroughId, floorId, assetId } = scope;
  // Dark pages on iOS redraw a tile: the one drawn the old way stays under
  // the new one till that has decoded (always the other look: there are two).
  const [look, setLook] = useState<{ dark: boolean; held: Tile | null }>({ dark, held: null });
  if (look.dark !== dark) setLook({ dark, held: look.held ? null : tile });
  // A transient offline response or reclaimed WebKit process used to
  // permanently disable sharp zoom until the user zoomed all the way out.
  useEffect(() => {
    if (!failed || attempt >= 2) return;
    const retry = setTimeout(() => {
      setReady(false);
      setDoc(null);
      setBusy(null);
      setPending(null);
      setFailed(false);
      setPageRows({});
      tried.current.clear();
      setAttempt(n => n + 1);
    }, attempt ? 3000 : 600);
    return () => clearTimeout(retry);
  }, [failed, attempt]);
  useEffect(() => {
    let live = true;
    const target = { userId, walkthroughId, floorId, assetId };
    void Promise.all([openPdf(target), pageEdits(target, pageIndex)]).then(([{ url, scope: pdf }, edits]) => {
      if (!live) return;
      setDoc({ url, sourceAssetId: pdf.sourceAssetId, rows: edits.filter(row => row.source_asset_id === pdf.sourceAssetId) });
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [userId, walkthroughId, floorId, assetId, pageIndex, attempt]);
  const sheetFor = useCallback((page: number, sourcePage: number, rows: Rows, live: boolean) => doc && JSON.stringify({
    sheet: { walkthroughId, floorId, assetId, sourceAssetId: doc.sourceAssetId, pageIndex: page, sourcePageIndex: sourcePage },
    url: doc.url, rows, previewOnly: true, liveDetail: live,
  }), [doc, walkthroughId, floorId, assetId]);
  // The next whole page to draw with Thin PDF lines, once its edits are in.
  const nextPage = thinLines === "off" ? undefined : thinPages?.find(page =>
    !tried.current.has(JSON.stringify([page.pageIndex, page.stamp, page.pixels, thinLines])));
  const nextRows = nextPage ? (nextPage.pageIndex === pageIndex ? doc?.rows : pageRows[nextPage.pageIndex]) : undefined;
  useEffect(() => {
    if (!doc || !nextPage || nextPage.pageIndex === pageIndex || nextPage.pageIndex in pageRows) return;
    let live = true;
    const page = nextPage.pageIndex;
    void pageEdits({ userId, walkthroughId, floorId, assetId, sourceAssetId: doc.sourceAssetId }, page).then(
      rows => { if (live) setPageRows(current => ({ ...current, [page]: rows.filter(row => row.source_asset_id === doc.sourceAssetId) })); },
      () => { if (live) setPageRows(current => ({ ...current, [page]: null })); });
    return () => { live = false; };
  }, [doc, nextPage, pageIndex, pageRows, userId, walkthroughId, floorId, assetId]);
  useEffect(() => {
    if (!ready || !doc || failed || busy || pending || !web.current) return;
    const send = (input: string, request: Request) => {
      web.current!.injectJavaScript("window.openSheet({..." + input + ",detail:" + JSON.stringify(request.detail) +
        (request.level !== "off" ? ",thinLines:" + JSON.stringify(request.level) : "") + "});true;");
      setBusy(request);
    };
    // The view first: a crop it doesn't have, or one drawn at another level.
    if (detail && !(tile && tile.level === thinLines && coversView(tile.detail, detail, frame, PixelRatio.get()))) {
      return send(sheetFor(pageIndex, sourceIndex, doc.rows, true)!, { detail, level: thinLines });
    }
    if (!nextPage || nextRows === undefined) return;
    tried.current.add(JSON.stringify([nextPage.pageIndex, nextPage.stamp, nextPage.pixels, thinLines]));
    // A page whose edits can't be read is left as saved.
    if (nextRows === null) return retried(n => n + 1);
    // Drawn on its own canvas and let go after, so other pages' PDF.js
    // resources never pile up in the host.
    send(sheetFor(nextPage.pageIndex, nextPage.sourceIndex, nextRows, false)!,
      { detail: { ...WHOLE_PAGE, pixels: nextPage.pixels }, level: thinLines, page: nextPage });
  }, [ready, doc, failed, busy, tile, detail, pending, frame, thinLines, nextPage, nextRows, sheetFor, pageIndex, sourceIndex]);
  useEffect(() => {
    if (failed || (ready && doc && !busy && !pending)) return;
    const timeout = setTimeout(() => setFailed(true), 30000);
    return () => clearTimeout(timeout);
  }, [doc, failed, ready, busy, pending]);

  const fail = () => setFailed(true);
  const dropHeld = () => setLook(current => current.held ? { ...current, held: null } : current);
  const shown: { image: Tile; dark: boolean }[] = [];
  if (look.held) shown.push({ image: look.held, dark: !dark });
  if (tile) shown.push({ image: tile, dark });
  if (pending && !failed) shown.push({ image: pending, dark });
  return <>
    {/* Keep the current sharp image mounted until its successor has decoded.
        A stable key promotes the loaded native view without decoding twice. */}
    {shown.map(({ image, dark: own }) => <Raster
      key={`${image.id}:${own}`} uri={image.uri} source={image.source} region={image.detail} dark={own}
      onLoad={image === pending ? () => { setTile(image); setPending(null); dropHeld(); }
        : image === tile && own === dark && look.held ? dropHeld : undefined}
      onError={image === pending ? fail : undefined}
      frame={frame} rotation={rotation} transform={transform} />)}
    {!failed && <View key={attempt} pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object> ref={web} textZoom={100} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
        onShouldStartLoadWithRequest={request => trusted(request.url)}
        onHttpError={fail} onError={fail} onContentProcessDidTerminate={fail}
        onMessage={({ nativeEvent }) => {
          if (!trusted(nativeEvent.url)) return;
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message.ready) { setReady(true); return; }
            const page = busy?.page;
            if (busy && page) {
              // Another page drawn whole: a bad one is left as saved, the view goes on.
              setBusy(null);
              const size = message.pageIndex === page.pageIndex && validDetailImage(message.preview)
                ? replySize(message.detail, page.aspect) : null;
              if (size) onThinPage?.({ ...page, id: ++pictureIds, uri: message.preview, source: size, level: busy.level });
              return;
            }
            if (!busy || message.pageIndex !== pageIndex || !validDetailImage(message.preview)) return fail();
            // Older hosts return a full-page preview. Never stretch it into a crop.
            const size = replySize(message.detail, source.width / source.height);
            if (!size) return fail();
            setPending({ id: ++pictureIds, uri: message.preview, detail: busy.detail, source: size, level: busy.level });
            setBusy(null);
          } catch { fail(); }
        }} />
    </View>}
  </>;
}
