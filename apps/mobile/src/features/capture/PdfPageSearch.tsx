import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { fonts } from "@/theme";
import { highlightParts, matchSteps } from "./searchMatches";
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
  const [step, setStep] = useState(-1);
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
    setStep(-1);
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
  const steps = matchSteps(matches);
  // Survey's ∧ ∨: step through every match; moving to another page jumps there.
  function stepTo(next: number) {
    if (!steps.length) return;
    const index = (next + steps.length) % steps.length;
    setStep(index);
    go(steps[index]!.pageIndex);
  }
  const toggles = [
    { glyph: "Aa", name: "Match case", on: matchCase, toggle: setCase },
    { glyph: "ab", name: "Whole word", on: wholeWord, toggle: setWord },
  ];
  const total = steps.length;
  const status = !query ? "" : error ? error : !result ? "Searching…" : total
    ? (step >= 0 ? `${step + 1} of ${total}` : `${total} ${total === 1 ? "match" : "matches"}`) + ` · ${matches.length} ${matches.length === 1 ? "page" : "pages"}`
    : result.failed ? "No matches on the pages searched." : result.hasText ? "" : "No searchable text in this PDF.";
  const muted = { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted, textAlign: "center" as const, paddingVertical: 16 };

  if (sources === "[]") return <Text style={muted}>This plan has no PDF pages to search.</Text>;
  return <View style={{ gap: 8 }}>
    {/* Survey's field: a search icon inside, an inline clear. */}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingHorizontal: 10,
      borderColor: colors.edge, borderWidth: 1, borderRadius: 6, backgroundColor: colors.paperDeep }}>
      <SurveyIcon name="search" size={16} color={colors.inkMuted} />
      <TextInput accessibilityLabel="Search PDF text" placeholder="Search PDF text" placeholderTextColor={colors.inkMuted}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search" maxLength={256}
        value={value} onChangeText={text => { if (!text.trim() || error) clear(); if (error) setRetry(n => n + 1); setValue(text); }}
        onSubmitEditing={() => stepTo(step + 1)}
        style={[type.body, { flex: 1, fontSize: 16, minHeight: 38, paddingVertical: 0, color: colors.ink }]} />
      {value.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10}
        onPress={() => { clear(); setValue(""); }}>
        <SurveyIcon name="close" size={14} color={colors.inkMuted} />
      </Pressable>}
    </View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {toggles.map(({ glyph, name, on, toggle }) => <Pressable key={name} accessibilityRole="checkbox" accessibilityLabel={name}
        accessibilityState={{ checked: on }} onPress={() => toggle(!on)} hitSlop={7}
        style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 6, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? colors.pressed : on ? colors.paperRaised2 : "transparent" })}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: on ? colors.accent : colors.inkSoft }}>{glyph}</Text>
      </Pressable>)}
      {/* A fixed-height status line, so results never jump as it changes. */}
      <Text style={[type.meta, { flex: 1, height: 18, textAlign: "right" }]} numberOfLines={1} accessibilityLiveRegion="polite">{status}</Text>
      {(["Previous match", "Next match"] as const).map(name => <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
        disabled={!total} hitSlop={7} onPress={() => stepTo(name === "Next match" ? step + 1 : step < 0 ? total - 1 : step - 1)}
        style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 6, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? colors.pressed : "transparent", transform: [{ rotate: name === "Next match" ? "0deg" : "180deg" }] })}>
        <SurveyIcon name="down" size={14} color={total ? colors.ink : colors.inkQuiet} />
      </Pressable>)}
    </View>
    {active && !error && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
      <WebView<object> key={retry} ref={web} textZoom={100} source={{ uri: editor.href }} originWhitelist={[editor.origin]}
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
    {!query ? <Text style={muted}>Type a word to search</Text> : null}
    {active && !error && !result ? [0, 1, 2].map(row => <View key={row} accessibilityElementsHidden
      style={{ height: 62, borderRadius: 6, backgroundColor: colors.paperRaised, opacity: 1 - row * 0.25 }} />) : null}
    {active && result && !error && !total && result.hasText && !result.failed ? <Text style={muted}>No matches for “{query}”</Text> : null}
    {active && !!result?.failed && <Text style={type.meta}>Some pages couldn’t be read.</Text>}
    {active && (error || !!result?.failed) ? <Button label="Retry" onPress={() => { clear(); setRetry(n => n + 1); }} /> : null}
    {matches.slice(0, limit).map(hit => {
      const current = step >= 0 && steps[step]?.pageIndex === hit.pageIndex;
      return <Pressable key={hit.pageIndex} accessibilityRole="button" accessibilityLabel={`Page ${hit.number}, ${hit.count} ${hit.count === 1 ? "match" : "matches"}`}
        onPress={() => { setStep(steps.findIndex(entry => entry.pageIndex === hit.pageIndex)); go(hit.pageIndex); }}
        style={({ pressed }) => ({ paddingVertical: 10, paddingLeft: current ? 10 : 0, gap: 4, borderTopWidth: 1, borderColor: colors.rule,
          borderLeftWidth: current ? 2 : 0, borderLeftColor: colors.accent,
          backgroundColor: pressed ? colors.pressed : current ? colors.paperRaised2 : "transparent" })}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={[type.label, { color: colors.ink }]}>Page {hit.number}</Text>
          <Text style={[type.meta, { fontVariant: ["tabular-nums"] }]}>{hit.count}</Text>
        </View>
        <Text style={type.body} numberOfLines={3}>{highlightParts(hit.snippet, query, matchCase, wholeWord).map((part, i) =>
          part.hit ? <Text key={i} style={{ color: colors.onAccent, backgroundColor: colors.accent }}>{part.text}</Text> : part.text)}</Text>
      </Pressable>;
    })}
    {matches.length > limit && <Button label="Show more pages" onPress={() => setLimit(n => n + 20)} />}
  </View>;
}
