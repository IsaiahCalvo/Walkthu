import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Appearance as NativeAppearance,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  APPEARANCE_STORAGE_KEY,
  parseAppearance,
  resolveTheme,
  type Appearance,
  type Theme,
} from "@/lib/appearance";
import { darkColors, lightColors, makeType, type Colors, type TypeStyles } from "@/theme";

// Appearance (KAL-907): Light, Dark or Match system, saved on this phone.
// Every screen reads its colours through useTheme() / makeStyles(), so a
// change repaints the app at once; Match system follows the phone live.
type ThemeValue = {
  theme: Theme;
  colors: Colors;
  type: TypeStyles;
  appearance: Appearance;
  setAppearance: (next: Appearance) => void;
};

const darkType = makeType(darkColors);
const lightType = makeType(lightColors);

const ThemeContext = createContext<ThemeValue>({
  theme: "dark",
  colors: darkColors,
  type: darkType,
  appearance: "dark",
  setAppearance: () => {},
});

// Renders nothing until the saved choice is read, so the app never paints in
// the wrong mode first.
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>("dark");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(APPEARANCE_STORAGE_KEY)
      .then((saved) => {
        if (!cancelled) setAppearanceState(parseAppearance(saved));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // System sheets, pickers and alerts take the chosen mode too (dark by
  // default, as KAL-945's dark-only shell had them); Match system hands the
  // choice back to the phone so useColorScheme() reports it again. Not on
  // Android: there it hides the phone's own mode from the web screens, which
  // ask for it in Match system.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    try {
      NativeAppearance.setColorScheme(appearance === "system" ? "unspecified" : appearance);
    } catch {
      // Older OS versions can't override the mode; the app's own colours still follow.
    }
  }, [appearance]);

  const theme = resolveTheme(appearance, systemScheme);

  // On an iPhone the keyboard brings back the clock colour the app started
  // with, black on a dark app after a change from Light: set it again. The
  // other colour goes first, since iOS skips a colour it thinks is on.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const again = () => {
      StatusBar.setBarStyle(theme === "light" ? "light-content" : "dark-content");
      StatusBar.setBarStyle(theme === "light" ? "dark-content" : "light-content");
    };
    const subs = (["keyboardWillShow", "keyboardDidShow", "keyboardDidHide"] as const).map((name) =>
      Keyboard.addListener(name, again),
    );
    return () => subs.forEach((sub) => sub.remove());
  }, [theme]);

  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    AsyncStorage.setItem(APPEARANCE_STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo<ThemeValue>(() => {
    return {
      theme,
      colors: theme === "light" ? lightColors : darkColors,
      type: theme === "light" ? lightType : darkType,
      appearance,
      setAppearance,
    };
  }, [appearance, setAppearance, theme]);

  if (!ready) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}

// A module's style sheet, built once per mode:
//   const useStyles = makeStyles((colors) => ({ screen: { backgroundColor: colors.paperDeep } }));
//   function Screen() { const styles = useStyles(); ... }
export function makeStyles<
  T extends { [K in keyof T]: ViewStyle | TextStyle | ImageStyle },
>(
  factory: (colors: Colors, type: TypeStyles) => T,
): () => T {
  const cache = new Map<Colors, T>();
  return function useStyles(): T {
    const { colors, type } = useTheme();
    let styles = cache.get(colors);
    if (!styles) {
      styles = StyleSheet.create(factory(colors, type));
      cache.set(colors, styles);
    }
    return styles;
  };
}
