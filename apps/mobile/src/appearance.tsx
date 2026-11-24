import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";
import { darkColors, makeType, type Colors, type TypeStyles } from "@/theme";

// Walkthru is dark only (owner 2026-11-24): no light mode and no Appearance
// setting, so every screen takes the dark colours.
type ThemeValue = {
  theme: "dark";
  colors: Colors;
  type: TypeStyles;
};

const DARK: ThemeValue = { theme: "dark", colors: darkColors, type: makeType(darkColors) };

const ThemeContext = createContext<ThemeValue>(DARK);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  return <ThemeContext.Provider value={DARK}>{children}</ThemeContext.Provider>;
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
