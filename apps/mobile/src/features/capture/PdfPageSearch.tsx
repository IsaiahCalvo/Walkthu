import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import type { PlanSheet } from "@/lib/planLayout";
import { openPdf, type DocumentScope } from "./pdfDocument";
import { editor, trusted } from "./pdfEditorUrl";

export type SearchMemory = { key: string; value: string; matchCase: boolean; wholeWord: boolean };
type Props = { memory?: { current: SearchMemory | null }; scope: DocumentScope; pages: PlanSheet[]; go: (pageIndex: number) => void };
type Hit = { source: number; count: number; snippet: string };
type Results = { hits: Hit[]; failed: number; hasText: boolean };

export function PdfPageSearch(props: Props) {
  const { userId, walkthroughId, floorId, assetId } = props.scope;
  return <Search key={JSON.stringify([userId, walkthroughId, floorId, assetId])} {...props} />;
}

function Search({ scope, pages, go, memory }: Props) {
  const { colors, type } = useTheme();
  // Keep the query for the next result, never the signed URL or PDF text.
  const key = JSON.stringify([scope.userId, scope.walkthroughId, scope.floorId, scope.assetId]);
  const previous = memory?.current?.key === key ? memory.current : null;
  const [value, setValue] = useState(previous?.value ?? "");
  const [matchCase, setCase] = useState(previous?.matchCase ?? false);
  const [wholeWord, setWord] = useState(previous?.wholeWord ?? false);
  useEffect(() => {
    if (memory) memory.current = { key, value, matchCase, wholeWord };
  }, [memory, key, value, matchCase, wholeWord]);
  const [retry, setRetry] = useState(0);
  const [url, setUrl] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Results>();
  const [limit, setLimit] = useState(20);
  const web = useRef<WebView<object>>(null);
  const request = useRef(0);
  const query = value.trim();
  const sources = JSON.stringify([...new Set(pages.filter(p => !p.blank).map(p => p.sourcePageIndex ?? p.pageIndex))]);
  const active = !!query && sources !== "[]";
  const { userId, walkthroughId, floorId, assetId } = scope;
  const fail = () => setError("Couldn’t search PDF text. Check your connection and try again.");

  useEffect(() => {
    if (!active) return;
    let current = true;
    void openPdf({ userId, walkthroughId, floorId, assetId }).then(doc => {
      if (current) setUrl(doc.url);
    }).catch(reason => {
      if (current) setError(reason instanceof Error ? reason.message : "Couldn’t open this PDF.");
    });
    return () => { current = false; };
  }, [active, userId, walkthroughId, floorId, assetId, retry]);

  useEffect(() => {
    const id = ++request.current;
    setResult(undefined);
    setLimit(20);
    if (!active || !ready || !url) return;
    const timer = setTimeout(() => {
      const input = { id, url, sources: JSON.parse(sources), query, matchCase, wholeWord };
      web.current?.injectJavaScript("window.searchPages(" + JSON.stringify(input) + ");true;");
    }, 180);
    return () => clearTimeout(timer);
  }, [active, query, matchCase, wholeWord, sources, url, ready, retry]);

  useEffect(() => {
    if (!active || error || result) return;
    const timer = setTimeout(fail, 45000);
    return () => clearTimeout(timer);
  }, [active, error, result, query, retry]);

  const clear = () => {
    setReady(false);
    setUrl("");
    setError("");
    setResult(undefined);
    request.current++;
  };
  const hits = new Map(result?.hits.map(hit => [hit.source, hit]));
  const matches = pages.flatMap((page, i) => {
    const hit = !page.blank && hits.get(page.sourcePageIndex ?? page.pageIndex);
    return hit ? [{ ...hit, pageIndex: page.pageIndex, number: i + 1 }] : [];
  });
  const options = [
    { name: "Match case", on: matchCase, toggle: setCase },
    { name: "Whole word", on: wholeWord, toggle: setWord },
  ];

  if (sources === "[]") return <Text style={type.body}>This plan has no PDF pages to search.</Text>;
  return <View style={{ gap: 8 }}>
    <TextInput accessibilityLabel="Search PDF text" placeholder="Search PDF text" placeholderTextColor={colors.inkMuted}
      autoCorrect={false} autoCapitalize="none" returnKeyType="search" maxLength={256}
      value={value} onChangeText={text => { if (!text.trim() || error) clear(); if (error) setRetry(n => n + 1); setValue(text); }}
      style={[type.body, { fontSize: 16, minHeight: 44, paddingHorizontal: 12, color: colors.ink,
        borderColor: colors.edge, borderWidth: 1, borderRadius: 6, backgroundColor: colors.paperDeep }]} />
    <View style={{ flexDirection: "row", gap: 16 }}>
      {options.map(({ name, on, toggle }) => <Pressable key={name} accessibilityRole="checkbox"
        accessibilityState={{ checked: on }} onPress={() => toggle(!on)}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={[type.body, { color: on ? colors.accent : colors.inkSoft }]}>{on ? "✓ " : ""}{name}</Text>
      </Pressable>)}
    </View>
    {active && !error && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
      <WebView<object> key={retry} ref={web} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
        onShouldStartLoadWithRequest={req => trusted(req.url)}
        onHttpError={fail} onError={fail} onContentProcessDidTerminate={fail}
        onMessage={({ nativeEvent }) => {
          if (!trusted(nativeEvent.url)) return;
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message.ready === true) { setReady(true); return; }
            if (message.id !== request.current) return;
            if (message.error || !Array.isArray(message.hits) || !message.hits.every((h: Hit) =>
              Number.isSafeInteger(h.source) && Number.isSafeInteger(h.count) && h.count > 0 && typeof h.snippet === "string")) {
              fail(); return;
            }
            setResult(message);
          } catch { fail(); }
        }} />
    </View>}
    {value.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
      style={{ minHeight: 44, justifyContent: "center" }} onPress={() => { clear(); setValue(""); }}>
      <Text style={[type.label, { color: colors.accent }]}>Clear search</Text>
    </Pressable>}
    {active && <Text style={type.meta} accessibilityLiveRegion="polite">{error || (!result ? "Searching…" :
      matches.length ? `${matches.length} matching ${matches.length === 1 ? "page" : "pages"}` :
      result.failed ? "No matches on the pages searched." : result.hasText ? "No matches." : "No searchable text in this PDF.")}</Text>}
    {active && !!result?.failed && <Text style={type.meta}>Some pages couldn’t be read.</Text>}
    {active && (error || !!result?.failed) ? <Button label="Retry" onPress={() => { clear(); setRetry(n => n + 1); }} /> : null}
    {matches.slice(0, limit).map(hit => <Pressable key={hit.pageIndex} accessibilityRole="button"
      onPress={() => go(hit.pageIndex)} style={{ paddingVertical: 10, gap: 4, borderTopWidth: 1, borderColor: colors.rule }}>
      <Text style={[type.label, { color: colors.ink }]}>Page {hit.number} · {hit.count} {hit.count === 1 ? "match" : "matches"}</Text>
      <Text style={type.body} numberOfLines={3}>{hit.snippet}</Text>
    </Pressable>)}
    {matches.length > limit && <Button label="Show more pages" onPress={() => setLimit(n => n + 20)} />}
  </View>;
}
