import { useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { Text, View } from "react-native";
import { confirm } from "@/components/dialogStore";
import { Button, Sheet } from "@/components/ui";
import { useTheme } from "@/appearance";
import type { MarkStroke, PlanMark } from "./marks";
import { batchEligible } from "./markBatch";
import { editedStroke, markFields, MarkEditFields, styleSummary } from "./MarkEditFields";

function nameOf(mark: PlanMark) {
  const { stroke } = mark;
  if (stroke.text) return stroke.text.kind === "callout" ? "Callout" : "Text";
  if (stroke.shape?.kind === "rect") return stroke.lineStyle === "cloud" ? "Cloud" : "Rectangle";
  const kind = stroke.shape?.kind ?? mark.kind ?? "pen";
  return typeof kind === "string" && kind ? kind[0]!.toUpperCase() + kind.slice(1) : "Markup";
}

export function MarkActionsSheet({ mark, canEdit, canUpdate, update, onRotate, selectMore, duplicate, remove, close, more, comment, dismissRef, startEditing = false, bottomInset }: {
  mark: PlanMark | null;
  /** The plan's dock, which the sheet stands on. */
  bottomInset?: number;
  /** Filled with this sheet's own dismiss, so Android Back takes the same path as a tap outside. */
  dismissRef?: MutableRefObject<((after?: () => void) => void) | null>;
  /** Open straight in Edit (a double tap on a text mark). */
  startEditing?: boolean;
  canEdit: boolean;
  canUpdate: boolean;
  update: (mark: PlanMark, stroke: MarkStroke) => Promise<void>;
  /** Turn on the angle grip on the plan. */
  onRotate?: (mark: PlanMark) => void;
  selectMore?: (mark: PlanMark) => void;
  duplicate: (mark: PlanMark) => Promise<void>;
  remove: (mark: PlanMark) => Promise<void>;
  close: () => void;
  more: () => void;
  comment?: () => void;
}) {
  const { type, colors } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState<ReturnType<typeof markFields> | null>(() =>
    startEditing && mark && canEdit && canUpdate && !mark.stroke.locked ? markFields(mark.stroke) : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const writing = useRef(false);
  const asking = useRef(false);
  // CaptureScreen keys each sheet by its selected revision. A write or
  // dismissal prompt can finish after the user has selected another mark.
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const editable = Boolean(mark && canEdit && !mark.stroke.locked);
  const adjustable = editable && canUpdate;
  const editing = adjustable && draft;
  const next = mark && editing ? editedStroke(mark.stroke, editing) : null;

  /** `after` runs once the sheet has closed (a dock press waits for it). */
  function dismiss(after?: () => void) {
    if (writing.current || !active.current) return;
    if (mark && editing && (next || editing.text !== mark.stroke.text?.value)) {
      if (asking.current) return;
      asking.current = true;
      void confirm({ title: "Discard markup changes?", message: "Your edits haven’t been saved.", cancelLabel: "Keep editing", confirmLabel: "Discard changes", danger: true })
        .then(ok => { if (ok && active.current && !writing.current) { close(); after?.(); } })
        .finally(() => { asking.current = false; });
    } else { close(); after?.(); }
  }

  if (dismissRef) dismissRef.current = mark ? dismiss : null;

  async function save(action: (mark: PlanMark) => Promise<void>) {
    if (!mark || !editable || writing.current || !active.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      await action(mark);
      if (active.current) close();
    } catch (reason) {
      if (active.current) setError(reason instanceof Error ? reason.message : "Couldn’t save this change. Try again.");
    } finally {
      writing.current = false;
      if (active.current) setBusy(false);
    }
  }

  const warning = error ? <Text accessibilityRole="alert" style={[type.body, { color: colors.dangerText }]}>{error}</Text> : null;
  return (
    <Sheet visible={mark !== null} title={mark ? nameOf(mark) : "Markup"} hideDone onClose={() => dismiss()} bottomInset={bottomInset}
      footer={editing ? (
        <View style={{ flex: 1, gap: 8 }}>
          {warning}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button label="Cancel" disabled={busy} onPress={() => dismiss()} />
            <Button label="Save changes" kind="primary" style={{ flexGrow: 1 }} disabled={busy || !next}
              onPress={() => { if (next) void save(row => update(row, next)); }} />
          </View>
        </View>
      ) : undefined}>
      {mark && editing ? (
        <MarkEditFields mark={mark} draft={editing} busy={busy}
          change={fields => { setDraft(fields); setError(""); }} />
      ) : mark ? (
        <>
          {mark.stroke.text?.value ? <Text style={type.body} numberOfLines={2}>{mark.stroke.text.value}</Text> : null}
          {editable ? (
            <>
              <Text style={type.body}>
                {confirming ? "Delete this markup? You can undo from the top bar." : styleSummary(mark.stroke)}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {!confirming && adjustable ? (
                  <>
                    <Button label="Edit" kind="primary" disabled={busy}
                      onPress={() => { setDraft(markFields(mark.stroke)); setError(""); }} />
                    {onRotate && !mark.stroke.text ? <Button label="Rotate" disabled={busy} onPress={() => onRotate(mark)} /> : null}
                  </>
                ) : null}
                {!confirming && adjustable && selectMore && batchEligible(mark) ? (
                  <Button label="Select more" disabled={busy} onPress={() => selectMore(mark)} />
                ) : null}
                {!confirming ? (
                  <Button label="Duplicate" disabled={busy} onPress={() => void save(duplicate)} />
                ) : null}
                <Button label={confirming ? "Delete markup" : "Delete"} kind={confirming ? "danger" : "dangerQuiet"} disabled={busy}
                  onPress={() => confirming ? void save(remove) : setConfirming(true)} />
              </View>
            </>
          ) : (
            <Text style={type.body}>{mark.stroke.locked ? "Locked markup" : "View only on this device."}</Text>
          )}
          {warning}
          {!confirming && comment ? <Button label="Comment" disabled={busy} onPress={comment} /> : null}
          {!confirming ? <Button label="More tools on web" disabled={busy} onPress={more} /> : null}
          <Button label="Cancel" disabled={busy} onPress={() => dismiss()} />
        </>
      ) : null}
    </Sheet>
  );
}
