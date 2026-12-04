import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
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
import { fonts, radius } from "@/theme";
import { EASE_OUT, MOTION_SLIDE_MS, useReduceMotion } from "@/lib/motion";
import { makeStyles, useTheme } from "@/appearance";

export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger" | "quiet";
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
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

/** A bare icon control. No circle or box behind it; a press tints it. */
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
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onDone?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** For a sheet whose footer already has Cancel, so Done would repeat it. */
  hideDone?: boolean;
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
  useEffect(() => {
    const duration = reduceMotion ? 0 : MOTION_SLIDE_MS;
    if (visible) {
      setMounted(true);
      slide.setValue(0);
      Animated.timing(slide, { toValue: 1, duration, easing: EASE_OUT, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(slide, { toValue: 0, duration, easing: EASE_OUT, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setMounted(false);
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
            { paddingBottom: keyboardUp ? 12 : Math.max(insets.bottom, 12) },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) }] },
          ]}
        >
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <Text style={type.title} numberOfLines={1}>
              {shown.current.title}
            </Text>
            {hideDone ? null : (
              <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button">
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

export function SectionLabel({ children }: { children: ReactNode }) {
  const { type } = useTheme();
  const styles = useStyles();
  return <Text style={[type.label, styles.sectionLabel]}>{children}</Text>;
}

const useStyles = makeStyles((colors) => ({
  button: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paper,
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
  buttonText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  primaryText: { color: colors.onAccent },
  dangerText: { color: colors.dangerText },
  iconButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
  },
  iconButtonActive: { backgroundColor: colors.accentTint },
  sheetLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, elevation: 50 },
  sheetBackdrop: { flex: 1, justifyContent: "flex-end" },
  scrim: { backgroundColor: colors.scrim },
  sheet: {
    maxHeight: "85%",
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.ruleStrong,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 8,
    backgroundColor: colors.ruleStrong,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  sheetDone: { fontFamily: fonts.medium, fontSize: 15, color: colors.accent },
  sheetBody: { padding: 16, gap: 14 },
  sheetFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
    flexDirection: "row",
    gap: 8,
  },
  sectionLabel: { marginBottom: -6 },
}));
