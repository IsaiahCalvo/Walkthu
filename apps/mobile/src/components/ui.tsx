import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, radii, radius } from "@/theme";
import { useReduceMotion } from "@/lib/motion";
import { SHEET, hitPad } from "@/phoneLayout";

// Survey's sheet curve, cubic-bezier(0.32, 0.72, 0, 1): 260ms up, 220ms down.
const SHEET_EASE = Easing.bezier(...SHEET.curve);
import { makeStyles, useTheme } from "@/appearance";

export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled,
  icon,
  style,
  size = "regular",
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger" | "quiet";
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** compact is Survey's 28px header button, padded out to a 44px touch. */
  size?: "regular" | "compact";
}) {
  const styles = useStyles();
  const compact = size === "compact";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={compact ? hitPad(28) : undefined}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        kind === "primary" && styles.primary,
        kind === "danger" && styles.danger,
        kind === "quiet" && styles.quiet,
        pressed && (kind === "primary" ? styles.primaryPressed : kind === "danger" ? styles.dangerPressed : styles.pressed),
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.buttonText,
          compact && styles.compactText,
          kind === "primary" && styles.primaryText,
          kind === "danger" && styles.dangerText,
          disabled && styles.disabledText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A bare icon control. No plate behind it; chosen is an accent glyph, as in Survey. */
export function IconButton({
  label,
  onPress,
  children,
  active,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active), disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        active && styles.iconButtonActive,
        pressed && styles.pressed,
        disabled && styles.iconDisabled,
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** A sheet that slides up from the bottom, like Survey's phone sheets. */
export function Sheet({
  visible,
  title,
  onClose,
  onDone = onClose,
  children,
  footer,
  hideDone = false,
  onExited,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onDone?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** For a sheet whose footer already has Cancel, so Done would repeat it. */
  hideDone?: boolean;
  /** Called once a sheet that was shown has slid all the way away. */
  onExited?: () => void;
}) {
  const { type } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  // Stays up while it slides away, showing what it showed when it was asked to close.
  const [mounted, setMounted] = useState(visible);
  const shown = useRef({ title, children, footer });
  if (visible) shown.current = { title, children, footer };
  // With the keyboard up the home-bar inset sits under the keyboard, so the
  // sheet drops it rather than leaving a gap above the keys.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardUp(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  });
  const wasShown = useRef(false);
  useEffect(() => {
    if (visible) {
      wasShown.current = true;
      setMounted(true);
      slide.setValue(0);
      Animated.timing(slide, { toValue: 1, duration: reduceMotion ? 0 : SHEET.openMs, easing: SHEET_EASE, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(slide, { toValue: 0, duration: reduceMotion ? 0 : SHEET.closeMs, easing: SHEET_EASE, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      if (wasShown.current) {
        wasShown.current = false;
        onExitedRef.current?.();
      }
    });
    // reduceMotion is read when a sheet opens or closes, not watched.
  }, [visible, slide]);
  if (!mounted && !visible) return null;
  // A plain overlay, not a native Modal: iOS will not open one Modal (the
  // camera, or the next sheet) while another is still closing.
  return (
    <View style={styles.sheetLayer} pointerEvents={visible ? "auto" : "none"}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.sheetBackdrop}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: slide }]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: keyboardUp ? 12 : insets.bottom + 12 },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) }] },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={styles.grabber} />
          </View>
          <View style={styles.sheetHead}>
            <Text style={[type.title, styles.sheetTitle]}>
              {shown.current.title}
            </Text>
            {hideDone ? null : (
              <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={styles.sheetDone}>Done</Text>
              </Pressable>
            )}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={styles.sheetBody}>
            {shown.current.children}
          </ScrollView>
          {shown.current.footer ? <View style={styles.sheetFooter}>{shown.current.footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/**
 * A Sheet inside a native Modal, so it also covers the tab bar, as Survey's
 * do. The Modal stays up until the sheet has slid away (Sheet's onExited),
 * so closing plays the slide instead of the Modal vanishing with the sheet
 * still in it. Anything that opens another Modal should wait for onExited:
 * iOS will not present one Modal while another is still on screen.
 */
export function SheetModal({
  visible,
  onExited,
  onRequestClose,
  ...sheet
}: Parameters<typeof Sheet>[0] & {
  /** Android back; the sheet's own onClose when left out. */
  onRequestClose?: () => void;
}) {
  const [held, setHeld] = useState(visible);
  if (visible && !held) setHeld(true);
  return (
    <Modal visible={visible || held} transparent animationType="none" onRequestClose={onRequestClose ?? sheet.onClose}>
      <Sheet
        {...sheet}
        visible={visible}
        onExited={() => {
          setHeld(false);
          onExited?.();
        }}
      />
    </Modal>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const { type } = useTheme();
  const styles = useStyles();
  return <Text style={[type.label, styles.sectionLabel]}>{children}</Text>;
}

const useStyles = makeStyles((colors) => ({
  // Survey's buttons: 6px corners, an edge-coloured outline for secondary,
  // a 600-weight label. Regular stays 40px for sheet footers.
  button: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: "transparent",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  // The main button is coral, as in Survey (suite colour rule: coral is the main button).
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  danger: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  quiet: { borderColor: "transparent", backgroundColor: "transparent" },
  // Suite rule: a press is a darker fill, never a fade, and never the same as rest.
  pressed: { backgroundColor: colors.pressed },
  primaryPressed: { backgroundColor: colors.accentPressed, borderColor: colors.accentPressed },
  dangerPressed: { backgroundColor: colors.dangerTintPressed },
  // Disabled is dimmed ink on a quiet fill, whatever the kind.
  disabled: { backgroundColor: colors.paperRaised, borderColor: colors.rule },
  disabledText: { color: colors.inkQuiet },
  iconDisabled: { opacity: 0.45 },
  compact: { minHeight: 28, height: 28, paddingHorizontal: 10, gap: 6 },
  buttonText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  compactText: { fontSize: 11 },
  primaryText: { color: colors.onAccent },
  dangerText: { color: colors.dangerText },
  iconButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
  },
  iconButtonActive: {},
  sheetLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, elevation: 50 },
  sheetBackdrop: { flex: 1, justifyContent: "flex-end" },
  // Survey's phone sheet backdrop: black at 30%.
  scrim: { backgroundColor: `rgba(0,0,0,${SHEET.backdropAlpha})` },
  sheet: {
    maxHeight: "85%",
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.edge,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 19,
    shadowOffset: { width: 0, height: -15 },
    elevation: 16,
  },
  handleRow: { height: SHEET.handleRow, alignItems: "center", justifyContent: "center" },
  grabber: {
    width: SHEET.handleWidth,
    height: SHEET.handleHeight,
    borderRadius: 2,
    backgroundColor: colors.edge,
  },
  sheetHead: {
    minHeight: SHEET.headRow,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: SHEET.inset,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  // Survey's sheet action word: 600 13 in plain ink, never the accent.
  sheetTitle: { flexShrink: 1 },
  sheetDone: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  sheetBody: { padding: SHEET.inset, gap: 12 },
  sheetFooter: {
    paddingHorizontal: SHEET.inset,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
    flexDirection: "row",
    gap: 8,
  },
  sectionLabel: { marginBottom: -6 },
}));
