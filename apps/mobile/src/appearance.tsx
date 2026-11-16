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
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import {
  darkColors,
  lightColors,
  makeType,
  type Colors,
  type TypeStyles,
} from "@/theme";

type ThemeValue = {
  theme: Theme;
  colors: Colors;
  type: TypeStyles;
  // False when the `appearance` beta flag is off: the phone stays dark and
  // Settings hides the choice.
  appearanceOn: boolean;
  appearance: Appearance;
  setAppearance: (next: Appearance) => void;
};

const darkType = makeType(darkColors);
const lightType = makeType(lightColors);

const ThemeContext = createContext<ThemeValue>({
  theme: "dark",
  colors: darkColors,
  type: darkType,
  appearanceOn: false,
  appearance: "dark",
  setAppearance: () => {},
});

// Renders nothing until the saved choice is read, so the app never paints in
// the wrong mode first.
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const appearanceOn = useMemo(() => isMobileFeatureOn("appearance"), []);
  const systemScheme = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>("dark");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!appearanceOn) {
      setReady(true);
      return;
    }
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
  }, [appearanceOn]);

  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    AsyncStorage.setItem(APPEARANCE_STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo<ThemeValue>(() => {
    const theme = appearanceOn ? resolveTheme(appearance, systemScheme) : "dark";
    return {
      theme,
      colors: theme === "light" ? lightColors : darkColors,
      type: theme === "light" ? lightType : darkType,
      appearanceOn,
      appearance,
      setAppearance,
    };
  }, [appearance, appearanceOn, setAppearance, systemScheme]);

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
