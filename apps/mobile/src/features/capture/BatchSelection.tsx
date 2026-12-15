import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import type { PlanMark } from "./marks";
import { batchEligible, type BatchGesture, type BatchTool } from "./markBatch";
import { sameStroke } from "./markSelection";

type Session = {
  scope: string;
  key: symbol;
  selected: PlanMark[];
  tool: BatchTool;
  removing: boolean;
  busy: boolean;
  message: string;
};

export function useBatchSelection(scope: string | null, visible: PlanMark[], duplicate: (marks: PlanMark[]) => Promise<void>) {
  const [session, setSession] = useState<Session | null>(null);
  const writing = useRef(false);
  const active = session && session.scope === scope ? session : null;
  const stale = active?.selected.some(mark => !visible.some(row => row.id === mark.id &&
    row.version === mark.version && row.kind === mark.kind && sameStroke(mark.stroke, row.stroke) && batchEligible(row)));
  useLayoutEffect(() => {
    if (session && !active) setSession(null);
    else if (active && stale) setSession({ ...active, selected: [], removing: false,
      message: "Marks changed. Select again." });
  }, [session, active, stale]);

  function start(key: string, first?: PlanMark) {
    if (writing.current) return;
    setSession({ scope: key, key: Symbol(), tool: "Tap", removing: false,
      selected: first && batchEligible(first) ? [first] : [], message: "", busy: false });
  }

  if (!active || stale) return { start, gesture: undefined, controls: null };
  function patch(values: Partial<Session>) {
    setSession(prev => prev && prev.key === active?.key ? { ...prev, message: "", ...values } : prev);
  }
  function close() {
    setSession(prev => prev?.key === active?.key ? null : prev);
  }
  async function copy() {
    if (!active || !active.selected.length || writing.current) return;
    writing.current = true;
    patch({ busy: true });
    try {
      await duplicate(active.selected);
      close();
    } catch (reason) {
      patch({ busy: false, message: reason instanceof Error ? reason.message : "Couldn’t duplicate. Try again." });
    } finally {
      writing.current = false;
    }
  }

  const gesture: BatchGesture = {
    tool: active.tool, removing: active.removing, selected: active.selected, busy: active.busy,
    choose(hits) {
      if (writing.current) return;
      setSession(prev => {
        if (!prev || prev.key !== active.key || prev.busy || prev.tool !== active.tool || prev.removing !== active.removing) return prev;
        const selected = new Map(prev.selected.map(mark => [mark.id, mark]));
        for (const hit of hits) {
          if (!batchEligible(hit)) continue;
          if (prev.removing) selected.delete(hit.id);
          else selected.set(hit.id, hit);
        }
        return { ...prev, selected: [...selected.values()], removing: prev.removing && selected.size > 0,
          message: hits.length ? "" : prev.removing ? "No selected marks here." : "No editable marks here." };
      });
    },
  };
  return { start, gesture, controls: <BatchControls session={active} patch={patch} copy={copy} close={close} /> };
}

function BatchControls({ session, patch, close, copy }: {
  session: Session; patch: (values: Partial<Session>) => void; close: () => void; copy: () => void;
}) {
  const { type } = useTheme();
  const styles = useStyles();
  const { selected, busy, tool, removing, message } = session;
  function choice(label: string, action: () => void, chosen?: boolean, disabled = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: chosen, disabled: disabled || busy }} disabled={disabled || busy} onPress={action}
      style={({ pressed }) => [styles.chip, chosen && styles.active, (pressed || disabled || busy) && styles.dim]}>
      <Text style={type.label}>{label}</Text>
    </Pressable>;
  }
  return <View style={styles.bar}>
    <View style={styles.line}>
      {(["Tap", "Box", "Lasso"] as const).map(method => choice(method, () => patch({ tool: method }), tool === method))}
      <View style={styles.rule} />
      {choice("Add", () => patch({ removing: false }), !removing)}
      {choice("Remove", () => patch({ removing: true }), removing, !selected.length)}
    </View>
    <View style={styles.line}>
      <Text style={[type.body, styles.count]} accessibilityLiveRegion="polite">{selected.length} selected</Text>
      {choice(busy ? "Copying…" : "Duplicate", copy, undefined, !selected.length)}
      {choice("Cancel", close)}
    </View>
    {message ? <Text accessibilityRole="alert" style={type.body}>{message}</Text> : null}
  </View>;
}

const useStyles = makeStyles(colors => ({
  bar: { backgroundColor: colors.paperDeep, paddingHorizontal: 6, paddingVertical: 4, gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 3, flexWrap: "wrap" },
  chip: { minWidth: 44, minHeight: 44, flexGrow: 1, paddingHorizontal: 5, alignItems: "center", justifyContent: "center",
    borderRadius: 8, borderColor: colors.rule, borderWidth: 1, backgroundColor: colors.paperRaised },
  active: { backgroundColor: colors.accentTint, borderColor: colors.accent, borderWidth: 2 },
  count: { flexGrow: 1, paddingHorizontal: 5 },
  rule: { width: 1, height: 24, backgroundColor: colors.ruleStrong },
  dim: { opacity: 0.45 },
}));
