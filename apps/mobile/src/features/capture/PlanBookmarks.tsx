import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, IconButton } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { useTheme } from "@/appearance";
import type { PlanSheet } from "@/lib/planLayout";

type Bookmark = { id: number; name: string; folder: string };

function readBookmarks(raw: string | null): Bookmark[] {
  const rows: unknown = JSON.parse(raw ?? "[]");
  if (!Array.isArray(rows)) throw Error();
  return rows.map(row => {
    // Existing phone bookmarks stored only the stable page index.
    if (Number.isSafeInteger(row)) return { id: row, name: "", folder: "" };
    if (!Number.isSafeInteger(row?.id) || typeof row.name !== "string" || typeof row.folder !== "string") throw Error();
    return row;
  });
}

export function PlanBookmarks({ storageKey, pages, current, go }: {
  storageKey: string; pages: PlanSheet[]; current: number; go: (id: number) => void;
}) {
  const { colors, type } = useTheme();
  const [saved, setSaved] = useState<Bookmark[]>();
  const [draft, setDraft] = useState<Bookmark>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      const rows = readBookmarks(raw);
      if (active) setSaved(rows);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [storageKey, attempt]);
  const selected = saved?.some(row => row.id === current);
  async function commit(next: Bookmark[]) {
    if (!saved || busy) return;
    setBusy(true);
    setError(false);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setDraft(undefined);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  const numbers = new Map(pages.map((page, i) => [page.pageIndex, i + 1]));
  const groups = new Map<string, Bookmark[]>();
  for (const row of saved ?? []) {
    if (!numbers.has(row.id)) continue;
    if (!groups.has(row.folder)) groups.set(row.folder, []);
    groups.get(row.folder)!.push(row);
  }
  function move(row: Bookmark, other: Bookmark) {
    if (!saved || !other) return;
    const next = saved.map(item => item === row ? other : item === other ? row : item);
    void commit(next);
  }
  return <>
    <Text style={type.meta}>Bookmarks on this device</Text>
    {error && <Text accessibilityRole="alert" style={{ color: colors.ink }}>Couldn’t {saved ? "save" : "load"} bookmarks.</Text>}
    {!saved && error && <Button label="Retry" onPress={() => { setError(false); retry(n => n + 1); }} />}
    {draft && saved ? <>
      {(["name", "folder"] as const).map(field => <TextInput key={field}
        accessibilityLabel={field === "name" ? "Bookmark name" : "Folder name"}
        placeholder={field === "name" ? "Page " + numbers.get(draft.id) : "Folder (optional)"}
        placeholderTextColor={colors.inkMuted} maxLength={80} editable={!busy}
        value={draft[field]} onChangeText={text => setDraft({ ...draft, [field]: text })}
        style={[type.body, { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.edge, borderRadius: 8 }]} />)}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button label="Save bookmark" kind="primary" disabled={busy} onPress={() => void commit(saved.map(item =>
          item.id === draft.id ? { ...draft, name: draft.name.trim(), folder: draft.folder.trim() } : item))} />
        <Button label="Cancel" disabled={busy} onPress={() => { setDraft(undefined); setError(false); }} />
      </View>
    </> : <>
      {pages.length > 0 && <Button disabled={busy || !saved} label={selected ? "Remove current bookmark" : "Bookmark current page"}
        onPress={() => saved && void commit(selected ? saved.filter(row => row.id !== current) :
          [...saved, { id: current, name: "", folder: "" }])} />}
      {saved && groups.size === 0 && <Text style={type.meta}>Bookmark a page to find it here later.</Text>}
      {Array.from(groups, ([folder, entries]) => <View key={folder}>
        {folder !== "" && <Text style={type.label}>{folder}</Text>}
        {entries.map((row, index) => {
          const page = "Page " + numbers.get(row.id);
          const label = row.name ? row.name + " · " + page : page;
          return <View key={row.id} style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: colors.rule }}>
            <Pressable accessibilityRole="button" accessibilityLabel={"Go to " + (row.name ? label : page.toLowerCase())}
              accessibilityState={{ selected: row.id === current }} onPress={() => go(row.id)}
              style={{ flex: 1, minHeight: 44, justifyContent: "center", paddingLeft: 8, borderLeftWidth: 2,
                borderLeftColor: row.id === current ? colors.accent : "transparent", backgroundColor: row.id === current ? colors.paperRaised2 : "transparent" }}>
              <Text numberOfLines={2} style={[type.body, { color: colors.ink }]}>{label}</Text>
            </Pressable>
            {entries.length > 1 && ([-1, 1] as const).map(direction => {
              const other = entries[index + direction];
              return <IconButton key={direction} disabled={busy || !other}
                label={"Move " + label + (direction < 0 ? " up" : " down")} onPress={() => other && move(row, other)}>
                <View style={{ transform: [{ rotate: direction < 0 ? "180deg" : "0deg" }] }}>
                  <SurveyIcon name="down" size={16} color={colors.ink} />
                </View>
              </IconButton>;
            })}
            <IconButton label={"Edit " + label} disabled={busy} onPress={() => setDraft(row)}>
              <SurveyIcon name="pen" size={16} color={colors.ink} />
            </IconButton>
          </View>;
        })}
      </View>)}
    </>}
  </>;
}
