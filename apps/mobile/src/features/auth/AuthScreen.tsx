import { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ExpoLinking from "expo-linking";
import { supabase } from "@/lib/supabase";
import {
  MOBILE_OAUTH_PROVIDERS,
  parseAuthCallback,
  type MobileOAuthProvider,
} from "./oauthCallback";

// walkthrough://auth-callback in the installed app, exp://…/--/auth-callback in Expo Go.
const AUTH_CALLBACK = ExpoLinking.createURL("auth-callback");

export function AuthScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    async function handle(url: string | null) {
      const answer = parseAuthCallback(url, AUTH_CALLBACK);
      if (!answer) return;
      if (answer.kind === "error") {
        Alert.alert("Sign-in failed", answer.message);
        return;
      }
      setPending(true);
      const { error } = await supabase.auth.exchangeCodeForSession(answer.code);
      setPending(false);
      if (error) Alert.alert("Sign-in failed", error.message);
    }
    void Linking.getInitialURL().then((url) => handle(url ?? null));
    const subscription = Linking.addEventListener("url", (event) => void handle(event.url));
    return () => subscription.remove();
  }, []);

  async function signInWith(provider: MobileOAuthProvider) {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: AUTH_CALLBACK,
        skipBrowserRedirect: true,
        ...(provider === "azure" ? { scopes: "email" } : {}),
      },
    });
    if (error || !data?.url) {
      Alert.alert("Sign-in failed", error?.message ?? "Could not open the sign-in page.");
      return;
    }
    await Linking.openURL(data.url);
  }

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

        {MOBILE_OAUTH_PROVIDERS.map(({ provider, label }) => (
          <Pressable
            key={provider}
            disabled={pending}
            onPress={() => void signInWith(provider)}
            style={[styles.providerButton, pending && styles.disabledButton]}
          >
            <Text style={styles.providerText}>{label}</Text>
          </Pressable>
        ))}
        <Text style={styles.divider}>or use email</Text>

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
  providerButton: {
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    padding: 12,
    alignItems: "center",
  },
  providerText: { color: "#14171f", fontWeight: "600" },
  divider: { color: "#5b6475", textAlign: "center", fontSize: 13 },
  primaryText: { color: "#fff", fontWeight: "700" },
  secondaryButton: { padding: 10, alignItems: "center" },
  secondaryText: { color: "#344054", fontWeight: "600" },
});
