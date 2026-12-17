import { Pressable, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { makeStyles, useTheme } from "@/appearance";
import { PUBLIC_DEFAULTS } from "@/lib/publicDefaults";
import { darkColors } from "@/theme";
import { toast } from "./toastStore";

const legalLinks = [
  { label: "Privacy Policy", path: "/privacy" },
  { label: "Terms of Service", path: "/terms" },
];

/** Opens a page inside the app (SH-32), in the app's own dark bar, never in the phone's browser. */
export async function openInApp(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: darkColors.paper,
      controlsColor: darkColors.ink,
      dismissButtonStyle: "close",
      enableBarCollapsing: true,
    });
  } catch {
    toast.error("Couldn't open the page. Check your connection and try again.");
  }
}

export function StoreLegalLinks() {
  const { type } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.links}>
      {legalLinks.map(({ label, path }) => (
        <Pressable
          key={path}
          accessibilityRole="link"
          onPress={() => void openInApp(PUBLIC_DEFAULTS.appUrl + path)}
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
