import { useEffect, useState } from "react";
import { Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button } from "@/components/ui";
import { useTheme } from "@/appearance";
import type { PlanSheet } from "@/lib/planLayout";

export function PlanBookmarks({ storageKey, pages, current, go }: {
  storageKey: string; pages: PlanSheet[]; current: number; go: (id: number) => void;
}) {
  const { colors } = useTheme();
  const [saved, setSaved] = useState<number[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      const ids: unknown = JSON.parse(raw ?? "[]");
      if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger)) throw Error();
      if (active) setSaved(ids);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [storageKey, attempt]);
  const selected = saved?.includes(current);
  async function toggle() {
    if (!saved || busy) return;
    const next = selected ? saved.filter(id => id !== current) : [...saved, current];
    setBusy(true);
    setError(false);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <>
    <Text style={{ color: colors.inkMuted }}>Bookmarks on this device</Text>
    {error && <Text accessibilityRole="alert" style={{ color: colors.ink }}>Couldn’t {saved ? "save" : "load"} bookmarks.</Text>}
    {!saved && error && <Button label="Retry" onPress={() => { setError(false); retry(n => n + 1); }} />}
    {pages.length > 0 && <Button disabled={busy || !saved} label={selected ? "Remove current bookmark" : "Bookmark current page"} onPress={() => void toggle()} />}
    {pages.map((page, i) => saved?.includes(page.pageIndex) ?
      <Button key={page.pageIndex} label={`Go to page ${i + 1}`} onPress={() => go(page.pageIndex)} /> : null)}
  </>;
}
