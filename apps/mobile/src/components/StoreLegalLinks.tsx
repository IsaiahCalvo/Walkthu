import { Pressable, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { makeStyles, useTheme } from "@/appearance";
import { PUBLIC_DEFAULTS } from "@/lib/publicDefaults";
import { darkColors, type Colors } from "@/theme";
import { toast } from "./toastStore";

const legalLinks = [
  { label: "Privacy Policy", path: "/privacy" },
  { label: "Terms of Service", path: "/terms" },
];

/**
 * Opens a page inside the app (SH-32), in a bar of the app's own colours
 * (the current Appearance; dark when none is given), never in the phone's browser.
 */
export async function openInApp(url: string, colors: Colors = darkColors): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: colors.paper,
      controlsColor: colors.ink,
      dismissButtonStyle: "close",
      enableBarCollapsing: true,
    });
  } catch {
    toast.error("Couldn't open the page. Check your connection and try again.");
  }
}

export function StoreLegalLinks() {
  const { colors, type } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.links}>
      {legalLinks.map(({ label, path }) => (
        <Pressable
          key={path}
          accessibilityRole="link"
          onPress={() => void openInApp(PUBLIC_DEFAULTS.appUrl + path, colors)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text style={[type.meta, styles.label]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 8 },
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8, borderRadius: 6 },
  pressed: { backgroundColor: colors.pressed },
  label: { color: colors.inkSoft, textDecorationLine: "underline" },
}));
