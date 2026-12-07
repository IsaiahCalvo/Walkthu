import { Alert, Linking, Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { PUBLIC_DEFAULTS } from "@/lib/publicDefaults";

const legalLinks = [
  { label: "Privacy Policy", path: "/privacy" },
  { label: "Terms of Service", path: "/terms" },
];

export function StoreLegalLinks() {
  const { type } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.links}>
      {legalLinks.map(({ label, path }) => (
        <Pressable
          key={path}
          accessibilityRole="link"
          onPress={() => void Linking.openURL(PUBLIC_DEFAULTS.appUrl + path).catch(() => {
            Alert.alert("Couldn't open the page", "Check your connection and try again.");
          })}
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
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  pressed: { backgroundColor: colors.pressed },
  label: { color: colors.inkSoft, textDecorationLine: "underline" },
}));
