// The app's one in-app dialog (SH-04), in Survey's look and motion
// (components/DialogCard.jsx): a panel card with a thin line, 10px corners
// and the dialog shadow, centred on the one modal scrim; the title at 16/700
// with an X on the right, one short message at 12 in text-3, and a footer bar
// on ground with Cancel on the left of the action. A destructive action is
// solid red. It fades in and grows from 98% over 150ms ease out, and leaves
// over 120ms ease in. Cancel, the X, a tap on the scrim, Android Back and the
// screen reader's escape all cancel.
//
// Ask from anywhere with `confirm({...})` or `notice({...})` (dialogStore.ts).
// It is an overlay at the app's root, not a native Modal, so it never races a
// closing Modal on iOS; a caller inside a native Modal (a SheetModal) waits
// for that sheet's onExited before it asks.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { X } from "lucide-react-native";
import { fonts, radii, shadowsFor } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { DIALOG_SCALE, EASE_IN, EASE_OUT, MOTION_MS, PRESS_SCALE, useReduceMotion } from "@/lib/motion";
import { useBackLayer } from "@/lib/backStack";
import { ICON_STROKE, hitPad } from "@/phoneLayout";
import { Button } from "./ui";
import { dialogStore, type DialogItem } from "./dialogStore";
import { useTopHost } from "./hostStack";

export { confirm, notice } from "./dialogStore";

export function DialogHost({ store = dialogStore }: { store?: typeof dialogStore }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduced = useReduceMotion();
  const [shown, setShownState] = useState<DialogItem | null>(null);
  const shownRef = useRef<DialogItem | null>(null);
  const setShown = (item: DialogItem | null) => {
    shownRef.current = item;
    setShownState(item);
  };
  const leaving = useRef(false);
  const [progress] = useState(() => new Animated.Value(0));
  const titleRef = useRef<ComponentRef<typeof Text> | null>(null);
  const latest = useRef({ reduced });
  latest.current = { reduced };

  function open(item: DialogItem) {
    setShown(item);
    progress.setValue(0);
    const ms = latest.current.reduced ? 0 : MOTION_MS.dialog;
    Animated.timing(progress, { toValue: 1, duration: ms, easing: EASE_OUT, useNativeDriver: true }).start(({ finished }) => {
      // The screen reader starts on the dialog's title.
      if (finished && titleRef.current) AccessibilityInfo.sendAccessibilityEvent?.(titleRef.current, "focus");
    });
  }

  // Inside a native Modal a second host takes over (hostStack.ts); this one
  // lets go of what it showed and picks the question up again when it is back on top.
  const showing = useTopHost("dialog");
  const showingRef = useRef(showing);
  showingRef.current = showing;
  useEffect(() => {
    if (!showing) {
      leaving.current = false;
      progress.stopAnimation?.();
      setShown(null);
      return;
    }
    const sync = () => {
      if (leaving.current) return;
      const next = store.current();
      if (next && next.id !== shownRef.current?.id) open(next);
    };
    sync();
    return store.subscribe(sync);
    // open reads the latest motion setting through a ref.
  }, [store, showing]);

  function answer(ok: boolean) {
    const item = shownRef.current;
    if (!item || leaving.current) return;
    leaving.current = true;
    store.answer(item.id, ok);
    const ms = latest.current.reduced ? 0 : MOTION_MS.dialogExit;
    Animated.timing(progress, { toValue: 0, duration: ms, easing: EASE_IN, useNativeDriver: true }).start(() => {
      if (!showingRef.current) return;
      leaving.current = false;
      const next = store.current();
      if (next) open(next);
      else setShown(null);
    });
  }

  useBackLayer(Boolean(shown), () => answer(false));

  if (!shown) return null;
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [DIALOG_SCALE, 1] });
  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]} />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => answer(false)}
        accessibilityRole="button"
        accessibilityLabel="Cancel"
        importantForAccessibility="no"
      />
      <Animated.View
        accessibilityViewIsModal
        accessibilityRole={shown.danger ? "alert" : undefined}
        onAccessibilityEscape={() => answer(false)}
        style={[styles.card, { opacity: progress, transform: [{ scale }] }]}
      >
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text ref={titleRef} accessibilityRole="header" style={styles.title}>{shown.title}</Text>
            {shown.message ? <Text style={styles.message}>{shown.message}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={hitPad(28)}
            onPress={() => answer(false)}
            style={({ pressed }) => [styles.close, pressed && !reduced && { transform: [{ scale: PRESS_SCALE }] }]}
          >
            <X size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
          </Pressable>
        </View>
        <View style={styles.footer}>
          {shown.cancelLabel !== null ? <Button label={shown.cancelLabel} onPress={() => answer(false)} /> : null}
          <Button label={shown.confirmLabel} kind={shown.danger ? "danger" : "primary"} onPress={() => answer(true)} />
        </View>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  layer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2000,
    elevation: 40,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  scrim: { backgroundColor: colors.dialogScrim },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radii.panel,
    overflow: "hidden",
    ...shadowsFor(colors).dialog,
  },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 14 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, letterSpacing: -0.24, color: colors.ink },
  message: { marginTop: 8, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.inkMuted },
  close: { width: 28, height: 28, alignItems: "center", justifyContent: "center", marginTop: -4, marginRight: -6 },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperDeep,
  },
}));
