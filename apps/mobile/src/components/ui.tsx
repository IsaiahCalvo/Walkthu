import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type KeyboardEvent,
  type PanResponderGestureState,
  type StyleProp,
  TextInput,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { fonts, radii, radius } from "@/theme";
import { EASE_OUT, MOTION_MS, PRESS_SCALE, useReduceMotion } from "@/lib/motion";
import { useBackLayer } from "@/lib/backStack";
import { ModalHosts, modalBack } from "./ModalHosts";
import { haptics } from "@/lib/haptics";
import {
  SHEET_DISMISS_DY,
  SHEET_FLING_CURVE,
  isBodySheetDrag,
  isSheetDrag,
  sheetDragOffset,
  sheetFlingCloseMs,
  sheetParkedOffset,
  revealScrollOffset,
  sheetReleaseAction,
  sheetSpringConfig,
} from "@/lib/sheetGesture";
import { createModalExitGate } from "@/lib/afterModalExit";
import { ICON_STROKE, SHEET, buttonHitPad, hitPad } from "@/phoneLayout";
import { makeStyles, useTheme } from "@/appearance";

/**
 * A field inside a sheet calls this on focus: the sheet's body scrolls it
 * above the keyboard. Outside a sheet it does nothing.
 */
const SheetRevealContext = createContext<() => void>(() => {});
export function useSheetReveal(): () => void {
  return useContext(SheetRevealContext);
}

// Survey's sheet curve, cubic-bezier(0.32, 0.72, 0, 1): 260ms up, 220ms down.
const SHEET_EASE = Easing.bezier(...SHEET.curve);
/** A close thrown by the finger: Survey's fling curve (lib/sheetGesture.ts). */
const FLING_EASE = Easing.bezier(...SHEET_FLING_CURVE);

// Made on first use, so a test that stubs React Native without it can still load this file.
let animatedPressable: ReturnType<typeof Animated.createAnimatedComponent<typeof Pressable>> | null = null;
function useAnimatedPressable() {
  animatedPressable ??= Animated.createAnimatedComponent(Pressable);
  return animatedPressable;
}

export type ButtonKind = "primary" | "secondary" | "danger" | "dangerQuiet" | "quiet";

/**
 * Survey's button (home/hub.css): a press shows at once and the release eases
 * back over --motion-state; `danger` is the solid red of a destructive
 * confirm's last step, `dangerQuiet` the outlined one with red words for a
 * destructive control that only asks; `busy` puts a small ring before the
 * words and keeps the button's size.
 */
export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled,
  busy = false,
  icon,
  style,
  size = "regular",
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** compact is Survey's 28px header button, padded out to a 44px touch. */
  size?: "regular" | "compact";
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduced = useReduceMotion();
  const AnimatedPressable = useAnimatedPressable();
  const compact = size === "compact";
  const off = Boolean(disabled || busy);
  const press = useRef(new Animated.Value(0)).current;
  const [focused, setFocused] = useState(false);
  const solid = kind === "primary" || kind === "danger";
  const rest =
    kind === "primary" ? colors.accent : kind === "danger" ? colors.dangerFill : "rgba(0,0,0,0)";
  const pressed =
    kind === "primary" ? colors.accentPressed : kind === "danger" ? colors.dangerPress : colors.pressed;
  const fill = press.interpolate({ inputRange: [0, 1], outputRange: [rest, pressed] });
  const textColor = disabled
    ? solid ? colors.inkMuted : colors.inkQuiet
    : kind === "primary" ? colors.onAccent : kind === "danger" ? colors.onDanger : kind === "dangerQuiet" ? colors.dangerText : colors.ink;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      onPressIn={() => {
        press.stopAnimation();
        press.setValue(1);
      }}
      onPressOut={() => {
        Animated.timing(press, { toValue: 0, duration: reduced ? 0 : MOTION_MS.state, easing: EASE_OUT, useNativeDriver: false }).start();
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hitSlop={buttonHitPad(size)}
      style={[
        styles.button,
        compact && styles.compact,
        kind === "primary" && styles.primary,
        kind === "danger" && styles.danger,
        kind === "quiet" && styles.quiet,
        { backgroundColor: fill },
        disabled && (solid ? styles.disabledSolid : styles.disabled),
        style,
      ]}
    >
      {focused ? <FocusRing /> : null}
      {busy ? <ActivityIndicator size="small" color={textColor} style={styles.busyRing} /> : icon}
      <Text style={[styles.buttonText, compact && styles.compactText, { color: textColor }]}>{label}</Text>
    </AnimatedPressable>
  );
}

/**
 * A bare icon control. No plate behind it; chosen is an accent glyph, as in
 * Survey. A press tightens the glyph to 92% over 80ms and settles back over
 * 120ms (states.css); Reduce motion keeps it still.
 */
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
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [focused, setFocused] = useState(false);
  const to = (value: number, ms: number) =>
    Animated.timing(scale, { toValue: value, duration: reduced ? 0 : ms, easing: EASE_OUT, useNativeDriver: true }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active), disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      onPressIn={() => to(PRESS_SCALE, MOTION_MS.pressIn)}
      onPressOut={() => to(1, MOTION_MS.pressOut)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[styles.iconButton, active && styles.iconButtonActive, disabled && styles.iconDisabled, style]}
    >
      {focused ? <FocusRing /> : null}
      <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * The 2px keyboard focus ring (SUITE-RULES "Keyboard focus always shows"),
 * 2px outside the control. A Pressable only takes focus from a keyboard
 * (an iPad's, or a phone's on Android), never from a touch, so it never
 * shows for a tap. Drawn over the control, so it never moves anything.
 */
export function FocusRing({ radius: corner = radius }: { radius?: number }) {
  const styles = useStyles();
  return <View pointerEvents="none" style={[styles.focusRing, { borderRadius: corner + 4 }]} />;
}

/**
 * A sheet that slides up from the bottom, like Survey's phone sheets
 * (src/mobile/useMobileSheetMotion.js):
 *  - it waits fully off screen (its own height below the edge), then slides
 *    up once over 260ms on the iOS sheet curve, and slides away over 220ms on
 *    the same curve before it unmounts;
 *  - the scrim fades in over --motion-dialog (150ms ease out) and goes with
 *    the sheet's close; while the sheet is pulled it lightens with it;
 *  - a pull from the handle or the head, or from the body while its list is
 *    at the top, moves the sheet with the finger; letting go past 82pt or on
 *    a flick faster than 0.65pt/ms closes it, otherwise it springs back;
 *  - a tap on the scrim, the X, Android Back and the screen reader's escape
 *    all call onClose, the same close a caller's save runs on;
 *  - Reduce motion: no slides; a drag still follows the finger and lands at once.
 */
export function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  onDone = onClose,
  children,
  footer,
  hideDone = false,
  closeButton = hideDone,
  dragToClose = true,
  bottomInset = 0,
  onExited,
}: {
  visible: boolean;
  title: string;
  /** One quiet line under the title (Survey's sheet subtitle, 12/16/500 text-3). */
  subtitle?: string;
  onClose: () => void;
  onDone?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** For a sheet whose footer already has Cancel, so Done would repeat it. */
  hideDone?: boolean;
  /** An X at the right of the head. On by default when there is no Done. */
  closeButton?: boolean;
  /** Pull down to close. On by default. */
  dragToClose?: boolean;
  /**
   * Room kept clear under the sheet and its scrim (the plan's dock), so the
   * sheet stands on it as Survey's do. The home-bar inset is then the dock's.
   */
  bottomInset?: number;
  /** Called once a sheet that was shown has slid all the way away. */
  onExited?: () => void;
}) {
  const { type, colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  // 1 open, 0 parked below the edge.
  const progress = useRef(new Animated.Value(0)).current;
  const scrim = useRef(new Animated.Value(0)).current;
  // The finger's pull, down positive, on top of the open slide.
  const drag = useRef(new Animated.Value(0)).current;
  // How far below rest the sheet is parked: its measured height. Until the
  // first layout it waits far below any screen.
  const parked = useRef(new Animated.Value(4000)).current;
  const [height, setHeight] = useState(0);
  const heightRef = useRef(0);
  // Stays up while it slides away, showing what it showed when it was asked to close.
  const [mounted, setMounted] = useState(visible);
  const shown = useRef({ title, subtitle, children, footer });
  if (visible) shown.current = { title, subtitle, children, footer };
  const titleRef = useRef<ComponentRef<typeof Text> | null>(null);
  // The sheet sits on the keyboard. React Native's KeyboardAvoidingView missed
  // it inside a native Modal: a field that takes focus as the sheet opens fires
  // the keyboard event before the view has measured itself, so it added no
  // room and the field stayed behind the keys. Instead, read the keyboard's
  // top edge straight from the event (and from Keyboard.metrics() in case it
  // was already up) and lift the sheet by that much, timed with the keyboard.
  // With the keyboard up the home-bar inset sits under it, so the sheet drops it.
  // Android: edge-to-edge windows no longer shrink for the keyboard, so the
  // lift is measured the same way; a window that did shrink measures 0.
  const [keyboardHeight, setKeyboardHeight] = useState(() => keyboardOverlap(Keyboard.metrics()?.screenY));
  const [keyboardShown, setKeyboardShown] = useState(() => Boolean(Keyboard.isVisible?.()));
  const keyboardUp = keyboardShown || keyboardHeight > 0;
  const keyboardNow = useRef(keyboardHeight);
  useEffect(() => {
    const move = (next: number, duration?: number) => {
      if (keyboardNow.current === next) return;
      keyboardNow.current = next;
      if (!reduceMotion) {
        const ms = duration && duration > 10 ? duration : 250;
        LayoutAnimation.configureNext({ duration: ms, update: { duration: ms, type: LayoutAnimation.Types.keyboard } });
      }
      setKeyboardHeight(next);
    };
    const onFrame = (event: KeyboardEvent) => {
      setKeyboardShown(true);
      move(keyboardOverlap(event.endCoordinates.screenY), event.duration);
      revealRef.current();
    };
    const onHide = (event?: KeyboardEvent) => {
      setKeyboardShown(false);
      move(0, event?.duration);
    };
    const subs =
      Platform.OS === "ios"
        ? [
            Keyboard.addListener("keyboardWillChangeFrame", onFrame),
            Keyboard.addListener("keyboardWillShow", onFrame),
            Keyboard.addListener("keyboardDidShow", onFrame),
            Keyboard.addListener("keyboardWillHide", onHide),
          ]
        : [Keyboard.addListener("keyboardDidShow", onFrame), Keyboard.addListener("keyboardDidHide", onHide)];
    const now = Keyboard.metrics();
    if (now) move(keyboardOverlap(now.screenY));
    return () => subs.forEach((sub) => sub.remove());
  }, [reduceMotion]);
  useEffect(() => {
    parked.setValue(sheetParkedOffset(height || 4000, keyboardHeight));
  }, [height, keyboardHeight, parked]);

  // Set on a release that closes, for the close slide to read.
  const flingMs = useRef<number | null>(null);
  const latest = useRef({ onClose, visible, reduceMotion, keyboardUp, dragToClose, height });
  latest.current = { onClose, visible, reduceMotion, keyboardUp, dragToClose, height };
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  });
  const running = useRef<Animated.CompositeAnimation | null>(null);
  const openWhenMeasured = useRef(false);
  const wasShown = useRef(false);

  function startOpen() {
    openWhenMeasured.current = false;
    const reduce = latest.current.reduceMotion;
    running.current?.stop();
    drag.setValue(0);
    const open = Animated.parallel([
      Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : SHEET.openMs, easing: SHEET_EASE, useNativeDriver: true }),
      Animated.timing(scrim, { toValue: 1, duration: reduce ? 0 : MOTION_MS.dialog, easing: EASE_OUT, useNativeDriver: true }),
    ]);
    running.current = open;
    open.start(({ finished }) => {
      if (!finished) return;
      // The screen reader starts on the sheet's title, not behind it.
      if (titleRef.current) AccessibilityInfo.sendAccessibilityEvent?.(titleRef.current, "focus");
    });
  }

  useEffect(() => {
    if (visible) {
      wasShown.current = true;
      setMounted(true);
      if (heightRef.current > 0) startOpen();
      else openWhenMeasured.current = true;
      return;
    }
    openWhenMeasured.current = false;
    running.current?.stop();
    const reduce = latest.current.reduceMotion;
    // Let go on a downward flick, it leaves at the finger's speed (Survey's
    // fling); otherwise the plain 220ms slide on the iOS sheet curve.
    const fling = flingMs.current;
    flingMs.current = null;
    const ms = reduce ? 0 : fling ?? SHEET.closeMs;
    const easing = fling ? FLING_EASE : SHEET_EASE;
    const close = Animated.parallel([
      Animated.timing(progress, { toValue: 0, duration: ms, easing, useNativeDriver: true }),
      Animated.timing(scrim, { toValue: 0, duration: ms, easing, useNativeDriver: true }),
    ]);
    running.current = close;
    close.start(({ finished }) => {
      if (!finished) return;
      drag.setValue(0);
      setMounted(false);
      if (wasShown.current) {
        wasShown.current = false;
        onExitedRef.current?.();
      }
    });
    // startOpen reads the latest props through refs.
  }, [visible, progress, scrim, drag]);

  // Android Back closes the newest open sheet first.
  useBackLayer(visible, () => latest.current.onClose());

  // The drag. One pan for the handle and head, one for the body that takes
  // over only from a list at its top; both move the same value.
  const scrollTop = useRef(0);
  // The focused field is scrolled into view once the keyboard and the sheet
  // have moved (the body shrinks as the sheet rises over the keys).
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const viewport = useRef(0);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealRef = useRef(() => {});
  revealRef.current = () => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      revealTimer.current = null;
      const input = TextInput.State?.currentlyFocusedInput?.();
      const scroller = scrollRef.current;
      const inner = scroller?.getInnerViewRef?.();
      if (!input || !scroller || !inner) return;
      try {
        input.measureLayout(inner, (_x, y, _w, h) => {
          const next = revealScrollOffset(y, h, scrollTop.current, viewport.current);
          if (next !== null) scroller.scrollTo({ y: next, animated: !latest.current.reduceMotion });
        }, () => {});
      } catch {
        // A field outside this sheet: nothing to scroll.
      }
    }, 280);
  };
  const [reveal] = useState(() => () => revealRef.current());
  useEffect(() => () => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
  }, []);
  const pastLine = useRef(false);
  const [pans] = useState(() => {
    const settle = (vy: number) => {
      drag.stopAnimation();
      if (latest.current.reduceMotion) {
        drag.setValue(0);
        return;
      }
      Animated.spring(drag, { ...sheetSpringConfig(vy), useNativeDriver: true }).start();
    };
    const handlers = {
      onPanResponderGrant: () => {
        drag.stopAnimation();
        pastLine.current = false;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_: GestureResponderEvent, g: PanResponderGestureState) => {
        const offset = sheetDragOffset(g.dy);
        drag.setValue(offset);
        const past = offset >= SHEET_DISMISS_DY;
        if (past && !pastLine.current) haptics.light();
        pastLine.current = past;
      },
      onPanResponderRelease: (_: GestureResponderEvent, g: PanResponderGestureState) => {
        if (sheetReleaseAction(sheetDragOffset(g.dy), g.vy) === "settle") {
          settle(g.vy);
          return;
        }
        flingMs.current = sheetFlingCloseMs(latest.current.height, g.vy);
        latest.current.onClose();
        // A caller may keep the sheet (it asks something first): it springs back.
        setTimeout(() => {
          if (!latest.current.visible) return;
          flingMs.current = null;
          settle(0);
        }, 300);
      },
      onPanResponderTerminate: () => settle(0),
    };
    return {
      head: PanResponder.create({
        ...handlers,
        onMoveShouldSetPanResponderCapture: (_, g) => latest.current.dragToClose && isSheetDrag(g.dx, g.dy),
      }),
      body: PanResponder.create({
        ...handlers,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          latest.current.dragToClose && isBodySheetDrag(g.dx, g.dy, scrollTop.current, latest.current.keyboardUp),
      }),
    };
  });

  if (!mounted && !visible) return null;
  const travel = Math.max(1, height);
  const scrimOpacity = Animated.multiply(
    scrim,
    drag.interpolate({ inputRange: [0, travel], outputRange: [1, 0], extrapolate: "clamp" }),
  );
  const translateY = Animated.add(Animated.multiply(Animated.subtract(1, progress), parked), drag);
  const restInset = bottomInset > 0 ? 0 : insets.bottom;
  const showClose = closeButton;
  // A plain overlay, not a native Modal: iOS will not open one Modal (the
  // camera, or the next sheet) while another is still closing.
  return (
    <View style={[styles.sheetLayer, bottomInset > 0 && { bottom: bottomInset, overflow: "hidden" }]} pointerEvents={visible ? "auto" : "none"}>
      {/* On the plan the sheet stands on the dock and slides away under it. */}
      <View style={[styles.sheetBackdrop, { paddingBottom: Math.max(0, keyboardHeight - bottomInset) }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: scrimOpacity }]} />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          importantForAccessibility="no"
        />
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            if (next <= 0) return;
            heightRef.current = next;
            if (next !== height) setHeight(next);
            parked.setValue(sheetParkedOffset(next, keyboardNow.current));
            if (openWhenMeasured.current && latest.current.visible) startOpen();
          }}
          style={[styles.sheet, { paddingBottom: keyboardUp ? 12 : restInset + 12 }, { transform: [{ translateY }] }]}
        >
          {/* Below the sheet's foot, so a pull upward never opens a gap. */}
          <View style={styles.sheetUnderfill} pointerEvents="none" />
          <View {...pans.head.panHandlers}>
            <View style={styles.handleRow}>
              <View style={styles.grabber} />
            </View>
            <View style={styles.sheetHead}>
              <View style={styles.sheetTitleBlock}>
                <Text ref={titleRef} accessibilityRole="header" style={[type.title, styles.sheetTitle]}>
                  {shown.current.title}
                </Text>
                {shown.current.subtitle ? <Text style={styles.sheetSubtitle}>{shown.current.subtitle}</Text> : null}
              </View>
              {hideDone ? null : (
                <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button" accessibilityLabel="Done">
                  <Text style={styles.sheetDone}>Done</Text>
                </Pressable>
              )}
              {showClose ? (
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={hitPad(28)}
                  style={({ pressed }) => [styles.sheetClose, pressed && !reduceMotion && { transform: [{ scale: PRESS_SCALE }] }]}
                >
                  <X size={13} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                </Pressable>
              ) : null}
            </View>
          </View>
          <View style={styles.sheetBodyWrap} {...pans.body.panHandlers}>
            <ScrollView
              ref={scrollRef}
              onLayout={(event) => { viewport.current = event.nativeEvent.layout.height; }}
              keyboardShouldPersistTaps="handled"
              bounces={false}
              scrollEventThrottle={16}
              onScroll={(event) => {
                scrollTop.current = event.nativeEvent.contentOffset.y;
              }}
              contentContainerStyle={styles.sheetBody}
            >
              <SheetRevealContext.Provider value={reveal}>{shown.current.children}</SheetRevealContext.Provider>
            </ScrollView>
          </View>
          {shown.current.footer ? <View style={styles.sheetFooter}>{shown.current.footer}</View> : null}
        </Animated.View>
      </View>
    </View>
  );
}

/** How far a keyboard whose top edge is at screenY covers the window. */
function keyboardOverlap(screenY: number | undefined): number {
  if (screenY === undefined) return 0;
  return Math.max(0, Math.round(Dimensions.get("window").height - screenY));
}

/**
 * For a field in a sheet: focus it once the sheet has finished sliding up.
 * Focusing during the slide (autoFocus) raced the opening Modal: the keyboard
 * came up before the sheet knew where it was, and the first letters typed
 * could be lost.
 */
export function useFocusWhenOpen(open: boolean): RefObject<ComponentRef<typeof TextInput> | null> {
  const ref = useRef<ComponentRef<typeof TextInput> | null>(null);
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => ref.current?.focus(), reduceMotion ? 50 : SHEET.openMs + 20);
    return () => clearTimeout(timer);
    // reduceMotion is read when the sheet opens, not watched.
  }, [open]);
  return ref;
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
  // onExited runs once the native Modal itself is gone (iOS onDismiss), never
  // in the commit that closes it: what it opens next (the next sheet, a
  // confirm, the camera) would otherwise be presented while this one is
  // still dismissing (lib/afterModalExit.ts).
  const [exit] = useState(() => createModalExitGate({ waitsForDismiss: Platform.OS === "ios" }));
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  useEffect(() => {
    if (visible) exit.cancel();
  }, [visible, exit]);
  useEffect(() => () => exit.cancel(), [exit]);
  return (
    <Modal
      visible={visible || held}
      transparent
      animationType="none"
      onRequestClose={modalBack(onRequestClose ?? sheet.onClose)}
      onDismiss={() => exit.dismissed()}
    >
      <Sheet
        {...sheet}
        visible={visible}
        onExited={() => {
          setHeld(false);
          exit.wait(() => onExitedRef.current?.());
        }}
      />
      {/* A toast or confirm asked for from inside the sheet shows over it, where the screen's own would. */}
      <ModalHosts toastTop="keep" />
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
  primary: { borderColor: colors.accent },
  // Survey's destructive confirm: a solid red fill with white words.
  danger: { borderColor: "transparent" },
  quiet: { borderColor: "transparent" },
  // Disabled is dimmed ink: a secondary keeps no fill and a thin line,
  // a primary or red one turns raised-2 grey (hub.css).
  disabled: { backgroundColor: "transparent", borderColor: colors.rule },
  disabledSolid: { backgroundColor: colors.paperRaised2, borderColor: colors.paperRaised2 },
  busyRing: { transform: [{ scale: 0.7 }], marginHorizontal: -3 },
  iconDisabled: { opacity: 0.45 },
  compact: { minHeight: 28, height: 28, paddingHorizontal: 10, gap: 6 },
  buttonText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  compactText: { fontSize: 11 },
  iconButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
  },
  iconButtonActive: {},
  focusRing: { position: "absolute", top: -4, right: -4, bottom: -4, left: -4, borderWidth: 2, borderColor: colors.focus },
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
  // The sheet's own fill carried below its foot for a pull upward.
  sheetUnderfill: { position: "absolute", left: 0, right: 0, top: "100%", height: 400, backgroundColor: colors.paper },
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
  sheetTitleBlock: { flex: 1, minWidth: 0, paddingVertical: 6 },
  sheetTitle: { flexShrink: 1 },
  sheetSubtitle: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted, marginTop: 2 },
  sheetClose: { width: 28, height: 28, alignItems: "center", justifyContent: "center", marginRight: -6 },
  sheetBodyWrap: { flexShrink: 1 },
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
