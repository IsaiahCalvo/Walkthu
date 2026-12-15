import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ExpoLinking from "expo-linking";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import Svg, { Path, Rect } from "react-native-svg";
import { StoreLegalLinks } from "@/components/StoreLegalLinks";
import { supabase } from "@/lib/supabase";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { MOBILE_OAUTH_PROVIDERS, parseAuthCallback, type MobileOAuthProvider } from "./oauthCallback";

// walkthrough://auth-callback in the installed app, exp://…/--/auth-callback in Expo Go.
const AUTH_CALLBACK = ExpoLinking.createURL("auth-callback");

WebBrowser.maybeCompleteAuthSession();

export function AuthScreen() {
  const { colors, type, theme } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState<MobileOAuthProvider | "apple" | "finishing" | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const appleRequest = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let active = true;
    void AppleAuthentication.isAvailableAsync().then((available) => {
      if (active) setAppleAvailable(available);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // The in-app browser and the link listener can both hand back the same code.
  const usedCodes = useRef(new Set<string>());
  // Testers and app-store reviewers have no Google or Microsoft account for
  // the app: five taps on the logo show an email sign-in for them.
  const [testerOpen, setTesterOpen] = useState(false);
  const logoTaps = useRef(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function testerSignIn() {
    setPending("finishing");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) Alert.alert("Sign-in failed", error.message);
    } catch {
      Alert.alert("Sign-in failed", "Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  async function finish(url: string | null) {
    const answer = parseAuthCallback(url, AUTH_CALLBACK);
    if (!answer) return;
    if (answer.kind === "error") {
      Alert.alert("Sign-in failed", answer.message);
      return;
    }
    if (usedCodes.current.has(answer.code)) return;
    usedCodes.current.add(answer.code);
    setPending("finishing");
    try {
      const { error } = await supabase.auth.exchangeCodeForSession(answer.code);
      if (error) Alert.alert("Sign-in failed", error.message);
    } catch {
      Alert.alert("Sign-in failed", "Check your connection and start sign-in again.");
    } finally {
      setPending(null);
    }
  }

  useEffect(() => {
    // A return link can also arrive from outside the in-app browser.
    void Linking.getInitialURL().then((url) => finish(url ?? null)).catch(() => setPending(null));
    const subscription = Linking.addEventListener("url", (event) => void finish(event.url));
    return () => subscription.remove();
  }, []);

  async function signInWithApple() {
    if (pending || appleRequest.current) return;
    appleRequest.current = true;
    setPending("apple");
    try {
      const nonce = Crypto.randomUUID();
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        ],
        nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
      });
      if (!credential.identityToken) throw new Error("Apple did not return a sign-in token. Try again.");
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: credential.identityToken,
        nonce,
      });
      if (error) throw error;

      // Apple returns the name in the credential on first consent.
      const { givenName, middleName, familyName } = credential.fullName ?? {};
      const fullName = [givenName, middleName, familyName].filter(Boolean).join(" ").trim();
      const metadata = data.user?.user_metadata;
      if (fullName && !metadata?.full_name && !metadata?.name) {
        const { error: nameError } = await supabase.auth.updateUser({ data: { full_name: fullName } });
        if (nameError) console.warn("Could not save the Apple account name", nameError.message);
      }
    } catch (error) {
      if ((error as { code?: string } | null)?.code !== "ERR_REQUEST_CANCELED") {
        Alert.alert("Apple sign-in failed", error instanceof Error ? error.message : "Try again.");
      }
    } finally {
      appleRequest.current = false;
      setPending(null);
    }
  }

  async function signInWith(provider: MobileOAuthProvider) {
    if (pending) return;
    setPending(provider);
    try {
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
      const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_CALLBACK);
      if (result.type === "success") {
        if (!parseAuthCallback(result.url, AUTH_CALLBACK)) {
          Alert.alert("Sign-in failed", "The sign-in page did not return a code. Try again.");
          return;
        }
        await finish(result.url);
      }
    } catch {
      Alert.alert("Sign-in failed", "Could not open or complete sign-in. Check your connection and try again.");
    } finally {
      // The link listener may still be exchanging the same code.
      setPending((current) => current === provider ? null : current);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.screen}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, {
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 28,
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
        }]}
      >
        <View style={styles.column}>
          <Pressable
            accessibilityLabel="Walkthrough"
            onPress={() => {
              logoTaps.current += 1;
              if (logoTaps.current >= 5) setTesterOpen(true);
            }}
          >
            <WalkthroughLogo size={30} color={colors.ink} />
          </Pressable>
          <View style={styles.middle}>
            {/* The tester form needs the room once the keyboard is up. */}
            {testerOpen ? null : (
              <>
                <Text style={styles.title}>Walk the site.{"\n"}Drop nodes as you go.</Text>
                <Text style={[type.body, styles.lead]}>
                  Sign in to your {SUITE_ACCOUNT_NAME} to open your walkthroughs.
                </Text>
              </>
            )}
            <View style={styles.buttons}>
              {appleAvailable ? (
                <View pointerEvents={pending ? "none" : "auto"} accessibilityElementsHidden={pending !== null}
                  style={pending && pending !== "apple" ? styles.dim : undefined}>
                  <AppleAuthentication.AppleAuthenticationButton
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
                    cornerRadius={radius}
                    style={styles.appleButton}
                    onPress={() => void signInWithApple()}
                  />
                </View>
              ) : null}
              {MOBILE_OAUTH_PROVIDERS.map(({ provider, label }) => (
                <Pressable
                  key={provider}
                  accessibilityRole="button"
                  disabled={pending !== null}
                  onPress={() => void signInWith(provider)}
                  style={({ pressed }) => [styles.provider, pressed && styles.pressed, pending && pending !== provider && styles.dim]}
                >
                  {provider === "google" ? <GoogleMark /> : <MicrosoftMark />}
                  <Text style={styles.providerText}>{label}</Text>
                  {pending === provider ? <ActivityIndicator color={colors.inkMuted} style={styles.spinner} /> : null}
                </Pressable>
              ))}
            </View>
            {testerOpen ? (
              <View style={styles.buttons}>
                <TextInput
                  accessibilityLabel="Tester email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  inputMode="email"
                  placeholder="Tester email"
                  placeholderTextColor={colors.inkMuted}
                  keyboardAppearance={theme}
                  value={email}
                  onChangeText={setEmail}
                  style={styles.input}
                />
                <TextInput
                  accessibilityLabel="Tester password"
                  placeholder="Password"
                  placeholderTextColor={colors.inkMuted}
                  keyboardAppearance={theme}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={() => void testerSignIn()}
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={pending !== null || !email.trim() || !password}
                  onPress={() => void testerSignIn()}
                  style={({ pressed }) => [styles.provider, styles.tester, pressed && styles.pressed]}
                >
                  <Text style={styles.providerText}>Sign in as a tester</Text>
                </Pressable>
              </View>
            ) : null}
            {pending === "finishing" || pending === "apple" ? <Text style={[type.meta, styles.finishing]}>Finishing sign-in…</Text> : null}
          </View>
          {testerOpen ? null : (
            <View style={styles.footer}>
              <Text style={[type.meta, styles.foot]}>Your walkthroughs save on this device and sync when it is online.</Text>
              <StoreLegalLinks />
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.7 17.7 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <Path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z" />
      <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.8 6C6.6 42.6 14.6 48 24 48z" />
    </Svg>
  );
}

function MicrosoftMark() {
  return (
    <Svg width={17} height={17} viewBox="0 0 22 22">
      <Rect x={0} y={0} width={10} height={10} fill="#F25022" />
      <Rect x={12} y={0} width={10} height={10} fill="#7FBA00" />
      <Rect x={0} y={12} width={10} height={10} fill="#00A4EF" />
      <Rect x={12} y={12} width={10} height={10} fill="#FFB900" />
    </Svg>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  scroll: { flexGrow: 1 },
  column: { flexGrow: 1, width: "100%" as const, maxWidth: 480, alignSelf: "center", gap: 20 },
  middle: { flexGrow: 1, justifyContent: "center", gap: 14 },
  appleButton: { width: "100%" as const, height: 50 },
  footer: { gap: 4 },
  title: { fontFamily: fonts.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.5, color: colors.ink },
  lead: { color: colors.inkMuted, marginBottom: 12 },
  buttons: { gap: 10 },
  provider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 50,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    backgroundColor: colors.paper,
  },
  providerText: { flex: 1, fontFamily: fonts.medium, fontSize: 15.5, color: colors.ink },
  input: {
    height: 46,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  tester: { justifyContent: "center" },
  spinner: { marginLeft: "auto" },
  pressed: { backgroundColor: colors.pressed },
  dim: { opacity: 0.45 },
  finishing: { textAlign: "center" },
  foot: { textAlign: "center", color: colors.inkMuted },
}));
