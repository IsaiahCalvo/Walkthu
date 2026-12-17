// The Node look on the phone: the web's look sheet (node-look-sheet.tsx and
// template-appearance-editor.tsx) in the app's own bottom sheet. Top to bottom:
// the live pin with the Category's name (pencil to rename), the glyph or icon,
// Reset, then Ring, Fill and Text color, one open at a time. Closing it any
// way but Cancel (the backdrop, Android Back, a drag down) saves the look on
// the way out, as the web and Survey do; Cancel drops the edits. It slides
// away at once and the save goes on behind it (the row shows the new look
// straight away); a refusal comes back as a toast.
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, TextInput, View, type GestureResponderEvent } from "react-native";
import { ChevronDown, Minus, PencilLine, Plus } from "lucide-react-native";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { Button, SheetModal, useSheetReveal } from "@/components/ui";
import { toast } from "@/components/toastStore";
import { ICON_STROKE, hitPad } from "@/phoneLayout";
import { EASE_OUT, MOTION_STATE_MS, useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { buildLookPatch, isLookDirty, lookStateFrom, type LookPatch, type LookState } from "@/lib/templateAppearance";
import { nameTooLongHint } from "@/lib/templateEdits";
import type { CategoryView } from "@/lib/templateOutbox";
import { ColorEditor, ColorPreview } from "./ColorEditor";
import { NodePin } from "./NodePin";

export const NOTHING_TO_SAVE_REASON = "Nothing to save yet. Change the look first.";
export const READ_ONLY_LOOK = "Shared template. Only its owner can change how its Nodes look.";

type Section = "ring" | "fill" | "text";
type Outcome = { ok: true } | { ok: false; reason: string };

function categoryColumns(category: CategoryView) {
  return {
    name: category.name,
    color: category.color,
    fill_color: category.fill_color ?? null,
    text_color: category.text_color ?? null,
    glyph: category.glyph ?? null,
    icon_storage_path: category.icon_storage_path ?? null,
    icon_mode: category.icon_mode ?? null,
    icon_offset_x: category.icon_offset_x ?? null,
    icon_offset_y: category.icon_offset_y ?? null,
    icon_scale: category.icon_scale ?? null,
  };
}

function Fold({ label, open, disabled, preview, onToggle, children }: {
  label: string;
  open: boolean;
  disabled?: boolean;
  preview: string;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: reduceMotion ? 0 : MOTION_STATE_MS, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [open, reduceMotion, turn]);
  return (
    <View style={styles.fold}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onToggle}
        style={({ pressed }) => [styles.foldHead, pressed && styles.pressed]}
      >
        <Text style={[styles.foldLabel, disabled && styles.dim]}>{label}</Text>
        <View style={styles.foldRight}>
          <ColorPreview value={preview} />
          <Animated.View style={{ opacity: disabled ? 0.35 : 1, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
            <ChevronDown size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
          </Animated.View>
        </View>
      </Pressable>
      {open ? <View style={styles.foldBody}>{children}</View> : null}
    </View>
  );
}

/** The glyph box: on focus the sheet scrolls it above the keyboard. */
function GlyphField(props: React.ComponentProps<typeof TextInput>) {
  const reveal = useSheetReveal();
  return <TextInput {...props} onFocus={(event) => { props.onFocus?.(event); reveal(); }} />;
}

/** Drag the icon inside the pin to move it; − and + scale it (web icon-framing-modal.tsx). */
function IconFraming({ category, state, onChange, disabled }: {
  category: CategoryView;
  state: LookState;
  onChange: (next: Partial<LookState>) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const box = 120;
  const start = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const clamp = (n: number) => Math.max(-1, Math.min(1, Math.round(n * 100) / 100));
  return (
    <View style={styles.framing}>
      <View style={styles.segment} accessibilityRole="radiogroup">
        {(["inset", "fullbleed"] as const).map((mode) => (
          <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ selected: state.iconMode === mode }} disabled={disabled}
            onPress={() => onChange({ iconMode: mode })}
            style={({ pressed }) => [styles.segmentItem, state.iconMode === mode && styles.segmentOn, pressed && styles.pressed]}>
            <Text style={[styles.segmentText, state.iconMode === mode && styles.segmentTextOn]}>{mode === "inset" ? "Inset" : "No ring"}</Text>
          </Pressable>
        ))}
      </View>
      <View
        accessibilityLabel="Drag to move the icon"
        style={[styles.frameBox, { width: box, height: box }]}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderGrant={(event: GestureResponderEvent) => {
          start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, ox: state.iconOffsetX, oy: state.iconOffsetY };
        }}
        onResponderMove={(event: GestureResponderEvent) => {
          const from = start.current;
          if (!from) return;
          onChange({
            iconOffsetX: clamp(from.ox + ((event.nativeEvent.pageX - from.x) / box) * 2),
            iconOffsetY: clamp(from.oy + ((event.nativeEvent.pageY - from.y) / box) * 2),
          });
        }}
        onResponderRelease={() => { start.current = null; }}
        onResponderTerminationRequest={() => false}
      >
        <NodePin size={96} look={{
          name: category.name, color: state.ringColor, fill: state.fillColor, textColor: state.textColor || null,
          glyph: state.glyph, iconUrl: category.iconUrl, iconMode: state.iconMode,
          iconOffsetX: state.iconOffsetX, iconOffsetY: state.iconOffsetY, iconScale: state.iconScale,
        }} />
      </View>
      <View style={styles.scaleRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Smaller icon" disabled={disabled} hitSlop={hitPad(32)}
          onPress={() => onChange({ iconScale: Math.max(0.1, Math.round((state.iconScale - 0.1) * 10) / 10) })}
          style={({ pressed }) => [styles.scaleButton, pressed && styles.pressed]}>
          <Minus size={14} color={colors.ink} strokeWidth={ICON_STROKE} />
        </Pressable>
        <Text style={styles.scaleText}>{Math.round(state.iconScale * 100)}%</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Larger icon" disabled={disabled} hitSlop={hitPad(32)}
          onPress={() => onChange({ iconScale: Math.min(4, Math.round((state.iconScale + 0.1) * 10) / 10) })}
          style={({ pressed }) => [styles.scaleButton, pressed && styles.pressed]}>
          <Plus size={14} color={colors.ink} strokeWidth={ICON_STROKE} />
        </Pressable>
        <Button label="Center" kind="quiet" size="compact" disabled={disabled}
          onPress={() => onChange({ iconOffsetX: 0, iconOffsetY: 0, iconScale: 1 })} />
      </View>
    </View>
  );
}

export function NodeLookSheet({
  category,
  readOnly,
  onCommit,
  onRename,
  onPickIcon,
  onRemoveIcon,
  onDismiss,
}: {
  /** The Category whose look is open; null shuts the sheet. */
  category: CategoryView | null;
  readOnly: boolean;
  onCommit: (patch: LookPatch) => Promise<Outcome>;
  onRename: (name: string) => Promise<Outcome>;
  /** Picks and uploads an icon; resolves once the Category points at it. */
  onPickIcon: () => Promise<Outcome | null>;
  /** Resolves with the columns it wrote, so the open sheet shows them. */
  onRemoveIcon: () => Promise<Outcome & { saved?: { color?: string; fill_color?: string; text_color?: null } }>;
  onDismiss: () => void;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const [state, setState] = useState<LookState | null>(null);
  const [open, setOpen] = useState<Section | null>(null);
  const [framing, setFraming] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [shownId, setShownId] = useState<string | null>(null);
  const busy = useRef(false);
  // The Category whose look was already handed over on the way out, so a
  // second close (a tap on the scrim during the slide) never saves twice.
  const handedOver = useRef<string | null>(null);
  // Set while the name field is open; Done and the blur that follows it commit once.
  const renamingRef = useRef(false);
  const removing = useRef(false);
  useLayoutGlide(`${open ?? ""}:${framing}:${error ?? ""}:${hint ?? ""}:${renaming}`, reduceMotion, category?.id ?? "");

  // A new Category opens on its saved look; the same one keeps the edits.
  if (category && shownId !== category.id) {
    setShownId(category.id);
    handedOver.current = null;
    renamingRef.current = false;
    setState(lookStateFrom(categoryColumns(category)));
    setOpen(null);
    setFraming(false);
    setHint(null);
    setError(null);
    setRenaming(false);
  }
  if (!category && shownId !== null) setShownId(null);

  const hasIcon = Boolean(category?.iconUrl || category?.icon_storage_path);
  const iconOnly = hasIcon && state?.iconMode === "fullbleed";
  const dirty = Boolean(category && state && isLookDirty(categoryColumns(category), state));

  function change(next: Partial<LookState>) {
    setState((current) => (current ? { ...current, ...next } : current));
    setHint(null);
    setError(null);
  }

  /**
   * Hands the look to the outbox and closes at once (Survey commits and slides
   * away). The row shows the new look straight away; a refusal is a toast.
   * Only a look that can't be built (a bad number) keeps the sheet open.
   */
  function saveAndClose(): void {
    if (!category || !state || busy.current) return;
    if (handedOver.current === category.id) return onDismiss();
    const built = buildLookPatch(state, hasIcon);
    if (!built.ok) {
      setError(built.reason);
      return;
    }
    handedOver.current = category.id;
    onDismiss();
    void onCommit(built.patch).then((result) => {
      if (!result.ok) toast.error(result.reason);
    }, () => toast.error("Couldn’t save the Node look."));
  }

  function leave() {
    if (uploading) return;
    if (readOnly || !dirty) return onDismiss();
    saveAndClose();
  }

  async function commitRename() {
    if (!category || !renamingRef.current) return;
    renamingRef.current = false;
    const next = nameDraft.trim();
    if (!next || next === category.name) {
      setRenaming(false);
      return;
    }
    const result = await onRename(next);
    if (result.ok) setRenaming(false);
    else {
      // Still open, so the next Done tries again.
      renamingRef.current = true;
      setError(result.reason);
    }
  }

  const look = category && state ? {
    name: category.name,
    color: state.ringColor,
    fill: state.fillColor,
    textColor: state.textColor.trim() || null,
    glyph: state.glyph,
    iconUrl: category.iconUrl ?? null,
    // "No ring" only applies while there is an icon (buildLookPatch saves inset).
    iconMode: hasIcon ? state.iconMode : "inset",
    iconOffsetX: state.iconOffsetX,
    iconOffsetY: state.iconOffsetY,
    iconScale: state.iconScale,
  } : null;

  const footer = readOnly ? (
    <View style={styles.footer}>
      <Button label="Close" kind="quiet" onPress={onDismiss} />
    </View>
  ) : (
    <View style={styles.footer}>
      {hint ? <Text style={styles.hint} accessibilityLiveRegion="polite">{hint}</Text> : <View style={styles.footerGap} />}
      <Button label="Cancel" kind="quiet" onPress={onDismiss} />
      <Button
        label="Save"
        kind="primary"
        onPress={() => {
          if (!dirty) return setHint(NOTHING_TO_SAVE_REASON);
          saveAndClose();
        }}
      />
    </View>
  );

  return (
    <SheetModal visible={category !== null} title="Node look" hideDone onClose={leave} footer={footer}>
      {category && state && look ? (
        <>
          {readOnly ? <Text style={styles.readOnly}>{READ_ONLY_LOOK}</Text> : null}
          <View style={styles.card}>
            <View style={[styles.cardRow, styles.headRow]}>
              <NodePin look={look} size={40} />
              <View style={styles.headText}>
                {renaming ? (
                  <>
                    <TextInput
                      autoFocus
                      selectTextOnFocus
                      value={nameDraft}
                      onChangeText={(text) => { setNameDraft(text); setError(null); }}
                      onSubmitEditing={() => void commitRename()}
                      onBlur={() => void commitRename()}
                      returnKeyType="done"
                      accessibilityLabel="Category name"
                      keyboardAppearance={theme}
                      style={styles.nameInput}
                    />
                    {nameTooLongHint(nameDraft, "Category name") ? (
                      <Text style={styles.error}>{nameTooLongHint(nameDraft, "Category name")}</Text>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{category.name}</Text>
                    {readOnly ? null : (
                      <Pressable accessibilityRole="button" accessibilityLabel="Rename category" hitSlop={hitPad(24)}
                        onPress={() => { setNameDraft(category.name); renamingRef.current = true; setRenaming(true); }}
                        style={({ pressed }) => [styles.pencil, pressed && styles.pressed]}>
                        <PencilLine size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                      </Pressable>
                    )}
                  </View>
                )}
                <Text style={styles.caption}>Node appearance</Text>
              </View>
            </View>

            <View style={styles.cardRow}>
              <Text style={styles.caption}>Glyph or icon</Text>
              <View style={styles.glyphRow}>
                <GlyphField
                  value={state.glyph}
                  onChangeText={(glyph) => change({ glyph })}
                  maxLength={2}
                  editable={!readOnly && !hasIcon}
                  accessibilityLabel="Glyph"
                  autoCorrect={false}
                  keyboardAppearance={theme}
                  style={[styles.glyph, (readOnly || hasIcon) && styles.dim]}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={readOnly || uploading}
                  onPress={() => {
                    if (busy.current) return;
                    setUploading(true);
                    setError(null);
                    void onPickIcon().then((result) => {
                      if (result && !result.ok) setError(result.reason);
                      if (result?.ok) change({ iconOffsetX: 0, iconOffsetY: 0, iconScale: 1 });
                    }).finally(() => setUploading(false));
                  }}
                  style={({ pressed }) => [styles.uploadButton, pressed && styles.pressed, (readOnly || uploading) && styles.dim]}
                >
                  <Text style={styles.uploadText}>{uploading ? "Uploading…" : hasIcon ? "Replace icon" : "Upload icon"}</Text>
                </Pressable>
              </View>
              {hasIcon ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: framing }} disabled={readOnly}
                    onPress={() => setFraming((on) => !on)}
                    style={({ pressed }) => [styles.uploadButton, styles.adjust, pressed && styles.pressed]}>
                    <Text style={styles.adjustText}>Adjust icon · {state.iconMode === "fullbleed" ? "no ring" : "inset"}</Text>
                  </Pressable>
                  {framing ? <IconFraming category={category} state={state} onChange={change} disabled={readOnly} /> : null}
                  <View style={styles.iconLine}>
                    <Text style={styles.caption}>Icon active · letter ignored</Text>
                    {readOnly ? null : (
                      <Pressable accessibilityRole="button" hitSlop={hitPad(20)}
                        onPress={() => {
                          // One removal at a time: a second tap while it runs does nothing.
                          if (removing.current) return;
                          removing.current = true;
                          void onRemoveIcon()
                            .then((result) => {
                              if (!result.ok) return setError(result.reason);
                              // Back to an inset pin, with the colours the server now has.
                              const saved = result.saved;
                              change({
                                iconMode: "inset",
                                ...(saved?.color ? { ringColor: saved.color } : {}),
                                ...(saved?.fill_color ? { fillColor: saved.fill_color } : {}),
                                ...(saved && "text_color" in saved ? { textColor: "" } : {}),
                              });
                            })
                            .finally(() => { removing.current = false; });
                        }}>
                        <Text style={styles.remove}>Remove</Text>
                      </Pressable>
                    )}
                  </View>
                </>
              ) : null}
            </View>

            <View style={[styles.cardRow, styles.resetRow]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Reset" disabled={readOnly} hitSlop={hitPad(28)}
                onPress={() => { setState(lookStateFrom(categoryColumns(category))); setHint(null); setError(null); }}
                style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
                <Text style={[styles.resetText, readOnly && styles.dim]}>Reset</Text>
              </Pressable>
            </View>

            <Fold label="Ring" open={open === "ring"} disabled={iconOnly} preview={state.ringColor}
              onToggle={() => setOpen((section) => (section === "ring" ? null : "ring"))}>
              <ColorEditor value={state.ringColor} onChange={(ringColor) => change({ ringColor })} emptyLabel="Transparent (no ring)" disabled={readOnly} />
            </Fold>
            <Fold label="Fill" open={open === "fill"} disabled={iconOnly} preview={state.fillColor}
              onToggle={() => setOpen((section) => (section === "fill" ? null : "fill"))}>
              <ColorEditor value={state.fillColor} onChange={(fillColor) => change({ fillColor })} emptyLabel="Transparent (no fill)" disabled={readOnly} />
            </Fold>
            <Fold
              label={iconOnly ? "Text color · transparent" : hasIcon ? "Text color · N/A while icon active" : "Text color"}
              open={open === "text"}
              disabled={iconOnly}
              preview={state.textColor.trim() || state.ringColor}
              onToggle={() => setOpen((section) => (section === "text" ? null : "text"))}
            >
              <ColorEditor value={state.textColor} onChange={(textColor) => change({ textColor })} emptyLabel="Match ring color" disabled={readOnly} />
            </Fold>
          </View>

          <View style={styles.paper} accessibilityLabel="How the Node looks on a plan">
            <NodePin look={look} size={20} />
            <NodePin look={look} size={28} />
            <NodePin look={look} size={36} />
          </View>
          {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
        </>
      ) : null}
    </SheetModal>
  );
}

const useStyles = makeStyles((colors) => ({
  readOnly: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.inkMuted },
  card: { borderWidth: 1, borderColor: colors.rule, borderRadius: radius, overflow: "hidden", backgroundColor: colors.paper },
  cardRow: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.rule, gap: 8 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  pencil: { width: 24, height: 24, alignItems: "center", justifyContent: "center", borderRadius: 4 },
  nameInput: {
    fontFamily: fonts.medium, fontSize: 16, color: colors.ink, paddingVertical: 2,
    borderBottomWidth: 1, borderColor: colors.accent,
  },
  caption: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  glyphRow: { flexDirection: "row", gap: 8 },
  glyph: {
    width: 48, height: 44, borderWidth: 1, borderColor: colors.rule, borderRadius: radius,
    textAlign: "center", fontFamily: fonts.mono, fontSize: 16, color: colors.ink,
  },
  uploadButton: {
    flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.rule, borderRadius: radius,
    alignItems: "center", justifyContent: "center", paddingHorizontal: 12,
  },
  uploadText: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  adjust: { flex: 0 },
  adjustText: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink },
  iconLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 },
  remove: { fontFamily: fonts.semibold, fontSize: 12, color: colors.dangerText },
  resetRow: { alignItems: "flex-end", paddingVertical: 4 },
  reset: { minHeight: 32, minWidth: 44, alignItems: "center", justifyContent: "center", borderRadius: radius, paddingHorizontal: 8 },
  resetText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  fold: { borderBottomWidth: 1, borderColor: colors.rule },
  foldHead: { minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  foldLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  foldRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  foldBody: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.rule },
  pressed: { backgroundColor: colors.pressed },
  dim: { opacity: 0.4 },
  paper: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18,
    paddingVertical: 14, borderRadius: radius, backgroundColor: colors.pageWhite,
  },
  error: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  footer: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  footerGap: { flex: 1 },
  hint: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  framing: { gap: 10, alignItems: "center", paddingTop: 4 },
  segment: { flexDirection: "row", borderWidth: 1, borderColor: colors.rule, borderRadius: radius, overflow: "hidden", alignSelf: "stretch" },
  segmentItem: { flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.paperRaised2 },
  segmentText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  segmentTextOn: { color: colors.ink },
  frameBox: { alignItems: "center", justifyContent: "center", borderRadius: radius, backgroundColor: colors.pageWhite },
  scaleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  scaleButton: { width: 32, height: 32, borderRadius: radius, borderWidth: 1, borderColor: colors.rule, alignItems: "center", justifyContent: "center" },
  scaleText: { minWidth: 44, textAlign: "center", fontFamily: fonts.mono, fontSize: 12, color: colors.inkSoft },
}));
