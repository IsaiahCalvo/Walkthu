import { useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { Text, TextInput, View } from "react-native";
import { confirm } from "@/components/dialogStore";
import { Button, Sheet, useFocusWhenOpen } from "@/components/ui";
import { makeStyles, useTheme } from "@/appearance";
import { radius } from "@/theme";
import type { MarkStroke, PlanMark } from "./marks";
import { editedStroke, markFields } from "./markFields";

/**
 * The words of a text box or callout. Survey types them in place on the page;
 * on the phone a short sheet holds the field, opened from the mark menu's
 * Edit text or a second tap on a picked text mark. Colour, size and the
 * frame are the strip's and the "…" settings sheet's, as in Survey.
 */
export function MarkTextSheet({ mark, update, close, dismissRef, bottomInset }: {
  mark: PlanMark | null;
  update: (mark: PlanMark, stroke: MarkStroke) => Promise<void>;
  close: () => void;
  /** Filled with this sheet's own dismiss, so Android Back takes the same path as a tap outside. */
  dismissRef?: MutableRefObject<((after?: () => void) => void) | null>;
  /** The plan's dock, which the sheet stands on. */
  bottomInset?: number;
}) {
  const styles = useStyles();
  const { type, colors } = useTheme();
  const original = mark?.stroke.text?.value ?? "";
  const [value, setValue] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const writing = useRef(false);
  const asking = useRef(false);
  const active = useRef(false);
  const field = useFocusWhenOpen(mark !== null);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const next = mark ? editedStroke(mark.stroke, { ...markFields(mark.stroke), text: value }) : null;
  const plain = mark?.stroke.text?.kind === "text";
  const label = plain ? "Text" : "Callout text";

  function dismiss(after?: () => void) {
    if (writing.current || !active.current) return;
    if (value !== original) {
      if (asking.current) return;
      asking.current = true;
      void confirm({ title: "Discard text changes?", message: "Your edits haven’t been saved.", cancelLabel: "Keep editing", confirmLabel: "Discard changes", danger: true })
        .then(ok => { if (ok && active.current && !writing.current) { close(); after?.(); } })
        .finally(() => { asking.current = false; });
    } else { close(); after?.(); }
  }
  if (dismissRef) dismissRef.current = mark ? dismiss : null;

  async function save() {
    if (!mark || !next || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      await update(mark, next);
      if (active.current) close();
    } catch (reason) {
      if (active.current) setError(reason instanceof Error ? reason.message : "Couldn’t save this change. Try again.");
    } finally {
      writing.current = false;
      if (active.current) setBusy(false);
    }
  }

  return <Sheet visible={mark !== null} title={plain ? "Edit text" : "Edit callout"} hideDone onClose={() => dismiss()} bottomInset={bottomInset}
    footer={<View style={{ flex: 1, gap: 8 }}>
      {error ? <Text accessibilityRole="alert" style={[type.body, { color: colors.dangerText }]}>{error}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button label="Cancel" disabled={busy} onPress={() => dismiss()} />
        <Button label="Save" kind="primary" style={{ flexGrow: 1 }} disabled={busy || !next} onPress={() => void save()} />
      </View>
    </View>}>
    <TextInput ref={field} accessibilityLabel={label} value={value} onChangeText={text => { setValue(text); setError(""); }}
      editable={!busy} multiline maxLength={4000} style={styles.input} placeholder={label} placeholderTextColor={colors.inkMuted} />
    {!value.trim() ? <Text accessibilityRole="alert" style={[type.body, { color: colors.dangerText }]}>{plain ? "Enter text." : "Enter callout text."}</Text> : null}
  </Sheet>;
}

const useStyles = makeStyles((colors, type) => ({
  input: { ...type.body, backgroundColor: colors.paperDeep, borderRadius: radius, borderWidth: 1, borderColor: colors.ruleStrong,
    minHeight: 96, maxHeight: 180, paddingHorizontal: 12, paddingVertical: 10, textAlignVertical: "top" },
}));
