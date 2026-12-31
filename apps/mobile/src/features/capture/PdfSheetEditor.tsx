import { useEffect, useRef, useState } from "react";
import { normalizeTextMarkup, type TextMarkup, type TextMarkupKind } from "../../../../web/src/lib/text-markup";
import { ScrollView, Modal, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { useTheme } from "@/appearance";
import { Button, Sheet } from "@/components/ui";
import { ModalHosts, modalBack } from "@/components/ModalHosts";
import { editor, trusted } from "./pdfEditorUrl";
import type { PlanSheet } from "@/lib/planLayout";
import { MarkComments } from "./MarkComments";
import { openPdf, pageEdits, saveShape, type CommentTarget, type DocumentScope, type ShapeTarget } from "./pdfDocument";

type Status = {
  pageIndex: number; reading: boolean; textMarks?: boolean; selected?: ShapeTarget & { locked: boolean };
  index: number; count: number; canPaste: boolean; canUndo: boolean; canRedo: boolean; moves: string[];
};
const arrange = [["forward", "Bring forward"], ["front", "Bring to front"], ["backward", "Send backward"], ["back", "Send to back"]] as const;

export function PdfSheetEditor({ scope, pages, start, close, preview, saveMarkup, initialReading = false }: {
  initialReading?: boolean;
  saveMarkup?: (target: number, markup: TextMarkup) => Promise<void> | undefined;
  scope: DocumentScope; pages: PlanSheet[]; start: number; close: () => void;
  preview: (pageIndex: number, uri: string) => void;
}) {
  const { colors, type } = useTheme();
  const web = useRef<WebView<object>>(null);
  const [document, setDocument] = useState<Awaited<ReturnType<typeof openPdf>>>();
  const startReading = useRef(initialReading);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(start);
  const [state, setState] = useState<Status>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pick, setPick] = useState<TextMarkup | null>(null);
  const [busy, setBusy] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [comments, setComments] = useState<CommentTarget | null>(null);
  const commentDismiss = useRef<((after?: () => void) => void) | null>(null);
  const active = useRef(false);
  const pending = useRef(false);
  const page = pages[index];
  const pageIndex = page?.pageIndex;
  const sourcePageIndex = page?.sourcePageIndex ?? pageIndex;
  const rotation = page?.rotation;
  const saving = useRef(0);
  const { userId, walkthroughId, floorId, assetId } = scope;

  useEffect(() => {
    active.current = true;
    let live = true;
    void openPdf({ userId, walkthroughId, floorId, assetId })
      .then(value => { if (live) setDocument(value); })
      .catch(reason => { if (live) setError(reason.message); });
    return () => { live = false; active.current = false; };
  }, [userId, walkthroughId, floorId, assetId, retry]);

  useEffect(() => {
    if (!document || !ready || pageIndex == null || sourcePageIndex == null) return;
    let live = true;
    const { walkthroughId, floorId, assetId, sourceAssetId } = document.scope;
    const sheet = { walkthroughId, floorId, assetId, sourceAssetId, pageIndex, sourcePageIndex, rotation };
    void pageEdits(document.scope, sheet.pageIndex).then(rows => {
      if (!live) return;
      const input = JSON.stringify({ sheet, url: document.url, rows });
      web.current?.injectJavaScript("window.openSheet(" + input + ");true;");
    }).catch(reason => { if (live) setError(reason.message); });
    return () => { live = false; };
  }, [document, pageIndex, sourcePageIndex, rotation, ready]);

  useEffect(() => {
    if (state || error) return;
    const timer = setTimeout(() => setError("The PDF took too long to load."), 30000);
    return () => clearTimeout(timer);
  }, [state, error, index, retry]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => {
      saving.current++;
      pending.current = false;
      setBusy(false);
      setError("Couldn’t confirm the save. Reload to check the sheet.");
    }, 30000);
    return () => clearTimeout(timer);
  }, [busy]);

  function command(name: string) {
    if (pending.current || busy || !state || error || comments) return;
    if (name !== "next" && name !== "text" && name !== "copy") {
      pending.current = true;
      setBusy(true);
    }
    web.current?.injectJavaScript("window.pdfCommand(" + JSON.stringify(name) + ");true;");
  }
  async function markWords(kind: TextMarkupKind) {
    if (!pick || pending.current || !state?.reading || !saveMarkup || index !== start || state.pageIndex !== pageIndex) return;
    pending.current = true;
    setBusy(true);
    try {
      const write = saveMarkup(state.pageIndex, { ...pick, kind });
      if (!write) throw new Error();
      await write;
      if (active.current) close();
    } catch {
      if (active.current) fail("Couldn’t save the text mark. Reload to try again.");
    }
  }
  function finish() {
    if (!pending.current) close();
  }
  function fail(reason: string) {
    saving.current++;
    pending.current = false;
    setBusy(false);
    setArranging(false);
    setError(reason);
  }
  async function receive(url: string, data: string) {
    if (!trusted(url) || !active.current || error) return;
    const attempt = saving.current;
    try {
      const message = JSON.parse(data);
      if (message.ready) { setReady(true); return; }
      if (message.error) { fail(message.error); return; }
      if (!page || !document) return;
      if (message.pageIndex === page.pageIndex && "pick" in message) {
        if (state?.reading && !pending.current && index === start && saveMarkup) {
          setPick(normalizeTextMarkup({ kind: "highlight", text: message.pick?.text, quads: message.pick?.quads }));
        }
        return;
      }
      if (message.state?.pageIndex === page.pageIndex) {
        if (!message.state.reading) setPick(null);
        if (startReading.current && web.current) {
          startReading.current = false;
          if (!message.state.reading) web.current.injectJavaScript('window.pdfCommand("text");true;');
        }
        setState(message.state);
        pending.current = false;
        setBusy(false);
      } else if (message.pageIndex === page.pageIndex && message.preview?.startsWith("data:image/jpeg;base64,")) {
        preview(page.pageIndex, message.preview);
      } else if (message.pageIndex === page.pageIndex && message.proposal && pending.current) {
        const revision = await saveShape(document.scope, page.pageIndex, message.proposal);
        if (active.current && saving.current === attempt) web.current?.injectJavaScript("window.confirmEdit(" + revision + ");true;");
      }
    } catch (reason) {
      if (active.current && saving.current === attempt) {
        web.current?.injectJavaScript("window.confirmEdit(null);true;");
        fail(reason instanceof Error ? reason.message : "Couldn’t save. Reload the sheet.");
      }
    }
  }

  function go(next: number) {
    if (pending.current || !pages[next]) return;
    setPick(null); setState(undefined);
    setIndex(next);
  }
  const marking = state?.reading && state.textMarks && index === start && !!saveMarkup;
  const selection = state?.selected;
  const controls = (action: string, label: string, disabled = false) =>
    <Button key={action} size="compact" label={label} disabled={disabled || busy || !!error} onPress={() => command(action)} />;
  return <Modal visible onRequestClose={modalBack(comments ? () => commentDismiss.current?.() : arranging ? () => setArranging(false) : finish)} animationType="slide">
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, paddingHorizontal: 10 }}>
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          <Button size="compact" kind="quiet" label="Done" onPress={finish} disabled={busy} />
        </View>
        <Text numberOfLines={1} style={[type.label, { fontVariant: ["tabular-nums"] }]}>PDF · {index + 1} / {pages.length}</Text>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          {controls("text", state?.reading ? "Shapes" : "Text", !state)}
        </View>
      </View>
      <View style={{ flex: 1, backgroundColor: colors.paperDeep }}>
        <WebView<object> key={retry} ref={web} textZoom={100} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
          onShouldStartLoadWithRequest={request => trusted(request.url)}
          onError={() => fail("Couldn’t load PDF tools. Check your connection.")}
          onHttpError={() => fail("The PDF tools are unavailable.")}
          onContentProcessDidTerminate={() => fail("The PDF closed. Reload to continue.")}
          onMessage={({ nativeEvent }) => void receive(nativeEvent.url, nativeEvent.data)}
          style={{ backgroundColor: colors.paperDeep, opacity: state ? 1 : 0 }} />
        {/* The sheet's paper in its own shape while the PDF opens, not a word. */}
        {!state && !error && <View accessibilityLabel="Opening PDF" style={{ position: "absolute", top: 24, bottom: 24, left: 16, right: 16,
          alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: "100%", maxHeight: "100%", aspectRatio: pages[index]?.aspect ?? 1.5, backgroundColor: colors.pageWhite, borderRadius: 1 }} />
        </View>}
      </View>
      {error ? <View style={{ gap: 12, padding: 16 }}>
        <Text accessibilityRole="alert" style={type.body}>{error}</Text>
        <Button label="Reload" onPress={() => {
          setPick(null); setState(undefined); setReady(false); setError(""); setDocument(undefined); setRetry(n => n + 1);
        }} />
      </View> : state ? <>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 10, gap: 8 }}>
          <Text accessibilityLiveRegion="polite" numberOfLines={2} style={[type.body, { flex: 1 }]}>
          {busy ? "Saving…" : marking ? "Hold a word and drag the handles. Choose a mark to save." : state.reading ? "Hold a word, then drag the handles to copy text." :
            selection ? (selection.subtype === "Circle" ? "Ellipse" : "Rectangle") + " · " + (state.index + 1) + " of " + state.count +
              (selection.locked ? " · Locked" : "") :
            state.count ? "Tap a shape. Tap again to select behind it." : "No editable shapes on this sheet."}
          </Text>
          {!state.reading && state.count > 1 && selection && <>
            {controls("next", "Next shape")}
            {!selection.locked && <Button size="compact" label="Arrange" disabled={busy || !state.moves.length}
              onPress={() => setArranging(true)} />}
          </>}
        </View>
        {marking && <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 10, gap: 6 }}>
          {([["highlight", "Highlight"], ["underline", "Underline"], ["strikeout", "Strikeout"], ["squiggly", "Squiggly"]] as const)
            .map(([kind, label]) => <Button key={kind} size="compact" label={label} disabled={!pick || busy}
              onPress={() => void markWords(kind)} />)}
        </ScrollView>}
        {!state.reading && (state.count > 0 || state.canPaste) && <View style={{
          flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center",
          columnGap: 8, rowGap: 16, paddingHorizontal: 8, paddingVertical: 8,
        }}>
          {selection && <>
            {controls("copy", "Copy")}
            {controls("cut", "Cut", selection.locked)}
            {controls("lock", selection.locked ? "Unlock" : "Lock")}
            <Button size="compact" label="Comment" disabled={busy} onPress={() => {
              if (document) setComments({ userId, walkthroughId, floorId, pageIndex: state.pageIndex,
                imported: { sourceId: selection.sourceId, subtype: selection.subtype, assetId, sourceAssetId: document.scope.sourceAssetId } });
            }} />
          </>}
          {state.canPaste && controls("paste", "Paste")}
          {state.count > 0 && !selection && controls("next", "Select shape")}
        </View>}
        <View style={{ minHeight: 48, flexDirection: "row", justifyContent: "space-evenly", alignItems: "center" }}>
          <Button size="compact" label="Previous" kind="quiet" disabled={busy || index === 0} onPress={() => go(index - 1)} />
          {controls("undo", "Undo", !state.canUndo)}
          {controls("redo", "Redo", !state.canRedo)}
          <Button size="compact" label="Next" kind="quiet" disabled={busy || index >= pages.length - 1} onPress={() => go(index + 1)} />
        </View>
      </> : null}
      <Sheet visible={arranging} title="Arrange shape" onClose={() => setArranging(false)}>
        {arrange.map(([move, label]) => <Button key={move} label={label} disabled={busy || !state?.moves.includes(move)}
          onPress={() => { setArranging(false); command(move); }} />)}
      </Sheet>
      {comments && <MarkComments target={comments} close={() => setComments(null)} dismissRef={commentDismiss} />}
    </SafeAreaView>
    {/* A confirm from the comments sheet shows over the editor, not behind it. */}
    <ModalHosts toastTop={48} />
  </Modal>;
}
