import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { supabase } from "@/lib/supabase";

export function AuthScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    const authCall =
      mode === "sign-in"
        ? supabase.auth.signInWithPassword({ email, password })
        : supabase.auth.signUp({ email, password });
    const { error } = await authCall;
    setPending(false);

    if (error) {
      Alert.alert("Authentication failed", error.message);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.screen}
    >
      <View style={styles.panel}>
        <Text style={styles.brand}>Walkthrough</Text>
        <Text style={styles.title}>Sign in before field capture</Text>
        <Text style={styles.body}>
          Walkthroughs cache locally for offline use, then sync through your
          Supabase account when the device is back online.
        </Text>

        <TextInput
          autoCapitalize="none"
          inputMode="email"
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        <TextInput
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          style={styles.input}
        />
        <Pressable
          disabled={pending}
          onPress={submit}
          style={[styles.primaryButton, pending && styles.disabledButton]}
        >
          <Text style={styles.primaryText}>
            {pending ? "Working..." : mode === "sign-in" ? "Sign in" : "Create account"}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>
            {mode === "sign-in" ? "Create an account" : "Use an existing account"}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f7f8fa",
    justifyContent: "center",
    padding: 20,
  },
  panel: {
    borderRadius: 8,
    borderColor: "#d8dde8",
    borderWidth: 1,
    backgroundColor: "#fff",
    padding: 20,
    gap: 12,
  },
  brand: { color: "#2563eb", fontWeight: "700" },
  title: { fontSize: 24, fontWeight: "700", color: "#14171f" },
  body: { color: "#5b6475", lineHeight: 21 },
  input: {
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 6,
    padding: 12,
    alignItems: "center",
  },
  disabledButton: { opacity: 0.6 },
  primaryText: { color: "#fff", fontWeight: "700" },
  secondaryButton: { padding: 10, alignItems: "center" },
  secondaryText: { color: "#344054", fontWeight: "600" },
});
