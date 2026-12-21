import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { SurveyIcon, type SurveyIconName } from "@/components/SurveyIcon";
import { fonts } from "@/theme";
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

export function useBatchSelection(scope: string | null, visible: PlanMark[], duplicate: (marks: PlanMark[]) => Promise<void>, resumeSelect = false, readText?: () => void) {
  const [session, setSession] = useState<Session | null>(null);
  const lastMode = useRef<BatchTool>("Box");
  const writing = useRef(false);
  const active = session && session.scope === scope ? session : null;
  const stale = active?.selected.some(mark => !visible.some(row => row.id === mark.id &&
    row.version === mark.version && row.kind === mark.kind && sameStroke(mark.stroke, row.stroke) && batchEligible(row)));
  useLayoutEffect(() => {
    if (active) lastMode.current = active.tool;
    if (!active && scope && resumeSelect) {
      setSession({ scope, key: Symbol(), tool: lastMode.current, selected: [], removing: false, busy: false, message: "" });
    } else if (session && !active) setSession(null);
    else if (active && stale) setSession({ ...active, selected: [], removing: false,
      message: "Marks changed. Select again." });
  }, [session, active, stale, scope, resumeSelect]);

  function start(key: string, first?: PlanMark, tool: BatchTool = "Tap") {
    if (writing.current) return;
    setSession({ scope: key, key: Symbol(), tool, removing: false,
      selected: first && batchEligible(first) ? [first] : [], message: "", busy: false });
  }

  if (!active || stale) return { start, gesture: undefined, close: undefined, controls: null };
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
  return { start, gesture, close, controls: <BatchControls readText={readText} session={active} patch={patch} copy={copy} close={close} /> };
}

function BatchControls({ session, patch, close, copy, readText }: {
  readText?: () => void;
  session: Session; patch: (values: Partial<Session>) => void; close: () => void; copy: () => void;
}) {
  const { type, colors } = useTheme();
  const styles = useStyles();
  const { selected, busy, tool, removing, message } = session;
  function choice(label: string, action: () => void, chosen?: boolean, disabled = false) {
    const glyph = MODE_GLYPHS[label];
    const mode = !!glyph;
    return <Pressable hitSlop={mode ? { top: 8, bottom: 8 } : undefined} key={label} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: chosen, disabled: disabled || busy }} disabled={disabled || busy} onPress={action}
      style={({ pressed }) => [mode ? styles.mode : styles.chip, chosen && (mode ? styles.chosen : styles.active),
        pressed && styles.pressed, (disabled || busy) && styles.dim]}>
      {glyph ? <SurveyIcon name={glyph} size={14} color={chosen ? colors.ink : colors.inkSoft} /> : null}
      <Text style={mode ? [styles.modeText, chosen && styles.chosenText] : [type.label, chosen && styles.chosenText]}>{label}</Text>
    </Pressable>;
  }
  return <View style={styles.bar}>
    <View style={[styles.line, !selected.length && styles.center]}>
      <View style={styles.modes}>
        {(["Box", "Lasso"] as const).map(method => choice(method, () => patch({ tool: method }), tool === method))}
        {readText && !selected.length && tool !== "Tap" ? choice("Text", readText) :
          choice("Tap", () => patch({ tool: "Tap" }), tool === "Tap")}
      </View>
      {!!selected.length && choice("Add", () => patch({ removing: false }), !removing)}
      {!!selected.length && choice("Remove", () => patch({ removing: true }), removing, !selected.length)}
    </View>
    {!!selected.length && <View style={styles.line}>
      <Text style={[type.body, styles.count]} accessibilityLiveRegion="polite">{selected.length} selected</Text>
      {choice(busy ? "Copying…" : "Duplicate", copy, undefined, !selected.length)}
      {choice("Cancel", close)}
    </View>}
    {message ? <Text accessibilityRole="alert" style={type.body}>{message}</Text> : null}
  </View>;
}

// Survey's Select strip draws each mode with its glyph beside the word.
const MODE_GLYPHS: Record<string, SurveyIconName> = {
  Box: "selectBox", Lasso: "selectLasso", Text: "selectText", Tap: "select",
};

const useStyles = makeStyles(colors => ({
  bar: { backgroundColor: colors.paper, paddingHorizontal: 6, paddingVertical: 4, gap: 2, borderBottomWidth: 1, borderColor: colors.rule },
  line: { flexDirection: "row", alignItems: "center", gap: 3, flexWrap: "wrap" },
  chip: { minWidth: 44, minHeight: 44, flexGrow: 1, paddingHorizontal: 5, alignItems: "center", justifyContent: "center",
    borderRadius: 8, borderColor: colors.rule, borderWidth: 1, backgroundColor: colors.paperRaised },
  // The suite's state rules: chosen is the selected fill, pressed a darker fill, never a fade.
  active: { backgroundColor: colors.paperRaised2, borderColor: colors.edge },
  pressed: { backgroundColor: colors.pressed },
  chosenText: { color: colors.ink },
  count: { flexGrow: 1, paddingHorizontal: 5 },
  center: { justifyContent: "center" },
  // Survey's Select strip toggle (KAL-962): a 28pt well with 2pt padding and
  // gap, so each segment is 24pt tall; 13pt words beside a 14pt glyph, and
  // 10pt of air each side so the chosen pill never hugs its word. The
  // chosen one is raised-2 with a small shadow.
  modes: { flexDirection: "row", height: 28, padding: 2, gap: 2, backgroundColor: colors.paperDeep, borderRadius: 10 },
  mode: { flexDirection: "row", gap: 5, height: 24, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  modeText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16, color: colors.inkSoft },
  chosen: { backgroundColor: colors.paperRaised2, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  dim: { opacity: 0.45 },
}));
