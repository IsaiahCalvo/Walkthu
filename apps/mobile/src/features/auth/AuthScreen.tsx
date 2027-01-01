import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ExpoLinking from "expo-linking";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import Svg, { Path, Rect } from "react-native-svg";
import type { Session } from "@supabase/supabase-js";
import { StoreLegalLinks } from "@/components/StoreLegalLinks";
import { supabase } from "@/lib/supabase";
import { mobileAppUrl } from "@/lib/env";
import { EASE_OUT, MOTION_STATE_MS, useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { haptics } from "@/lib/haptics";
import {
  companyDomainFrom, companySignInErrorMessage, companySignInRequiredFor, companySignInRequiredMessage,
} from "../../../../web/src/lib/company-sign-in";
import { PASSKEY_FAILED_MESSAGE, PASSKEY_LOST_MESSAGE } from "../../../../web/src/lib/passkey-sign-in";
import { enterRecoveryCode, proveSecondStep, secondStepErrorMessage } from "../../../../web/src/lib/second-step-sign-in";
import { waitingSignIn } from "../../../../web/src/lib/supabase/second-step";
import { withHumanCheck } from "../../../../web/src/vendor/survey-home/humanCheck.js";
import { HomeIcon } from "@/components/homeIcons";
import { SurveyIcon } from "@/components/SurveyIcon";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import {
  askForSignedAnswer, kalvoeSignInStart, MOBILE_OAUTH_PROVIDERS, parseAuthCallback,
  type AuthCallback, type MobileOAuthProvider, type SignedAnswerRequest,
} from "./oauthCallback";
import { useHumanCheck } from "./HumanCheck";
import { passkeysAreOnHere, startPasskey, takePasskey } from "./passkey";

// walkthrough://auth-callback in the installed app, exp://…/--/auth-callback in Expo Go.
const AUTH_CALLBACK = ExpoLinking.createURL("auth-callback");

// The sign-in the app asked for, until its signed answer comes back. On the
// phone's disk, as the code's own secret is: Android can end the app while the
// person is on Google's page.
const ASKED_KEY = "kalvoe.sign-in.asked";
async function takeAsked(): Promise<SignedAnswerRequest | null> {
  const kept = await AsyncStorage.getItem(ASKED_KEY);
  await AsyncStorage.removeItem(ASKED_KEY);
  return kept ? JSON.parse(kept) as SignedAnswerRequest : null;
}

/** True for a link that brings back a sign-in's answer: this screen takes it. */
export function isSignInAnswer(url: string | null): boolean {
  return parseAuthCallback(url, AUTH_CALLBACK) !== null;
}

WebBrowser.maybeCompleteAuthSession();

/** onClose: Home with no account is under this screen, so it can close. */
export function AuthScreen({ onClose }: { onClose?: () => void }) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [pending, setPending] = useState<MobileOAuthProvider | "apple" | "passkey" | "password" | "company" | "finishing" | null>(null);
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

  const [passkeys, setPasskeys] = useState(false);
  useEffect(() => {
    let active = true;
    void passkeysAreOnHere().then((on) => { if (active) setPasskeys(on); }).catch(() => {});
    return () => { active = false; };
  }, []);

  // The sign-in server can ask whether a person is here (KAL-1086).
  const [humanCheck, askHuman] = useHumanCheck();

  // A sign-in that still wants the code from the authenticator app (KAL-1086),
  // whichever way it came. The app itself reads it as signed out.
  const [waiting, setWaiting] = useState<Session | null>(null);
  useEffect(() => {
    let active = true;
    const look = () => void waitingSignIn(supabase.auth).then((found) => {
      if (!active) return;
      setWaiting(found);
      if (found) setPassword("");
    }).catch(() => {});
    look();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Not inside the call: it holds the sign-in that this reads.
      if (!session) setTimeout(look, 0);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  // The in-app browser and the link listener can both hand back the same code.
  const answers = useRef(new Map<string, Promise<"older" | void>>());
  const wide = useWindowDimensions().width >= 768;
  const reduceMotion = useReduceMotion();
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) { enter.setValue(1); return; }
    const animation = Animated.timing(enter, {
      toValue: 1, duration: MOTION_STATE_MS, easing: EASE_OUT, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [enter, reduceMotion]);

  // Android's Back closes it, before the page under it goes back.
  useEffect(() => {
    if (!onClose) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const [company, setCompany] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [work, setWork] = useState("");
  const [errorText, setErrorText] = useState("");
  const [focused, setFocused] = useState<"email" | "password" | null>(null);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const busy = pending !== null;
  const filled = company ? !!work.trim() : !!email.trim() && !!password;
  const canSubmit = !busy && filled;
  // The error box glides in and out instead of shoving the form (SH-15).
  useLayoutGlide(errorText ? "error" : "", reduceMotion);

  /** A failed sign-in says so in the card, as Survey's AuthModal does, never in a system alert. */
  function fail(message: string) {
    haptics.error();
    setErrorText(message);
  }

  function showCompany(on: boolean, message = "") {
    Keyboard.dismiss();
    setPassword("");
    if (on) setWork(email.trim());
    setErrorText(message);
    setCompany(on);
  }

  async function openAccount(view: "create" | "forgot") {
    Keyboard.dismiss();
    try {
      // The web forms manage email verification, consent and password recovery.
      await WebBrowser.openBrowserAsync(mobileAppUrl() + "/auth?view=" + view);
    } catch {
      setErrorText("Couldn’t open the account page. Check your connection and try again.");
    }
  }

  async function submit() {
    if (!canSubmit) return;
    Keyboard.dismiss();
    setErrorText("");
    if (company) return signInWith("company");
    setPending("password");
    try {
      const address = email.trim();
      // As on web, the optional domain lookup must not stall a password login.
      const required = await Promise.race([
        companySignInRequiredFor(supabase, address),
        new Promise<boolean>(resolve => setTimeout(() => resolve(false), 1500)),
      ]);
      if (required) {
        showCompany(true, companySignInRequiredMessage(companyDomainFrom(address)));
        return;
      }
      const { error } = await withHumanCheck((pass) => supabase.auth.signInWithPassword({
        email: address, password, ...(pass ? { options: { captchaToken: pass } } : {}),
      }), { action: "login", ask: askHuman });
      if (error) fail(error.message);
    } catch {
      fail("Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  /** Answers "older" when the server refused a signed answer: the sheet then asks for a code. */
  async function finish(url: string | null): Promise<"older" | void> {
    const answer = parseAuthCallback(url, AUTH_CALLBACK);
    if (!answer) return;
    if (answer.kind === "error") {
      fail(`Sign-in failed: ${answer.message}`);
      return;
    }
    // Android brings one answer twice: from the sheet and as a link.
    const once = answer.kind === "code" ? answer.code : answer.kind === "signed" ? answer.token : answer.address.split("#")[0]!;
    const running = answers.current.get(once) ?? takeAnswer(answer);
    answers.current.set(once, running);
    return running;
  }

  async function takeAnswer(answer: Extract<AuthCallback, { kind: "code" | "signed" | "passkey" }>): Promise<"older" | void> {
    setPending("finishing");
    try {
      if (answer.kind === "code") {
        const { error } = await supabase.auth.exchangeCodeForSession(answer.code);
        if (error) fail(error.message);
        return;
      }
      if (answer.kind === "passkey") {
        const refreshToken = await takePasskey(answer.address, AUTH_CALLBACK).catch(() => "");
        if (refreshToken === "") return fail(PASSKEY_LOST_MESSAGE);
        if (!refreshToken) return;
        const { error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
        if (error) fail(PASSKEY_FAILED_MESSAGE);
        return;
      }
      const request = await takeAsked();
      // An old link, long after its sign-in ended.
      if (!request) return;
      if (answer.state !== request.state) {
        fail("Sign-in did not come back to Walkthru. Try again.");
        return;
      }
      const { error } = await supabase.auth.signInWithIdToken({
        provider: request.provider, token: answer.token, nonce: request.nonce,
      });
      if (!error) return;
      console.warn("The server refused the signed answer", error.message);
      return "older";
    } catch {
      fail("Sign-in failed. Check your connection and start sign-in again.");
    } finally {
      setPending(null);
    }
  }

  useEffect(() => {
    // A return link can also arrive from outside the in-app browser.
    void Linking.getInitialURL().then((url) => finish(url ?? null)).then((next) => {
      // No sheet is open to ask again.
      if (next === "older") fail("Sign-in failed. Try again.");
    }).catch(() => setPending(null));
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
        fail(error instanceof Error ? `Apple sign-in failed: ${error.message}` : "Apple sign-in failed. Try again.");
      }
    } finally {
      appleRequest.current = false;
      setPending(null);
    }
  }

  async function signInWithPasskey() {
    if (pending) return;
    setPending("passkey");
    setErrorText("");
    try {
      const result = await WebBrowser.openAuthSessionAsync(await startPasskey(AUTH_CALLBACK), AUTH_CALLBACK);
      if (result.type === "success") await finish(result.url);
    } catch {
      fail("Could not open or complete sign-in. Check your connection and try again.");
    } finally {
      setPending((current) => current === "passkey" ? null : current);
    }
  }

  async function signInWith(provider: MobileOAuthProvider | "company", olderWay = false) {
    if (pending) return;
    const domain = provider === "company" ? companyDomainFrom(work) : "";
    if (provider === "company" && !domain) {
      setErrorText("Enter your work email or company domain.");
      return;
    }
    setPending(provider);
    setErrorText("");
    try {
      const { data, error } = provider === "company"
        ? await withHumanCheck((pass) => supabase.auth.signInWithSSO({
          domain,
          options: { redirectTo: AUTH_CALLBACK, skipBrowserRedirect: true, ...(pass ? { captchaToken: pass } : {}) },
        }), { action: "sso", ask: askHuman })
        : await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: AUTH_CALLBACK,
            skipBrowserRedirect: true,
            ...(provider === "azure" ? { scopes: "email" } : {}),
            // As on the web and in Survey: always let the person pick which
            // Google or Microsoft account (KAL-947). The sign-in sheet shares
            // Safari's accounts, so without it the last account is reused.
            queryParams: { prompt: "select_account" },
          },
        });
      if (error || !data || !("url" in data) || !data.url) {
        if (provider === "company") fail(error?.code === "human_check_failed" ? error.message : companySignInErrorMessage(error, domain));
        else fail(error?.message ?? "Sign-in failed. Could not open the sign-in page.");
        return;
      }
      let start = kalvoeSignInStart(data.url);
      if (provider !== "company" && !olderWay) {
        const request: SignedAnswerRequest = { provider, state: Crypto.randomUUID(), nonce: Crypto.randomUUID() };
        await AsyncStorage.setItem(ASKED_KEY, JSON.stringify(request));
        start = askForSignedAnswer(
          data.url, request.state, await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, request.nonce),
        );
      }
      const result = await WebBrowser.openAuthSessionAsync(start, AUTH_CALLBACK);
      if (result.type === "success") {
        if (!parseAuthCallback(result.url, AUTH_CALLBACK)) {
          fail("Sign-in failed. The sign-in page did not return a code. Try again.");
          return;
        }
        if (await finish(result.url) === "older") await signInWith(provider, true);
      }
    } catch {
      fail("Could not open or complete sign-in. Check your connection and try again.");
    } finally {
      // The link listener may still be exchanging the same code.
      setPending((current) => current === provider ? null : current);
    }
  }

  // Survey AuthModal's x: 24px, 14px in from the corner, a 44px reach.
  const closeButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={10}
      onPress={onClose}
      style={({ pressed }) => [
        styles.close,
        wide ? { top: 14, right: 14 } : { top: insets.top + 14, right: insets.right + 14 },
        pressed && styles.pressed,
      ]}
    >
      <HomeIcon name="close" size={13} color={colors.inkMuted} />
    </Pressable>
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, wide && styles.backdrop]}
    >
      {/* The code starts at the top: an iPhone keeps the place the password was scrolled to, and the title sits above it. */}
      <ScrollView
        key={waiting ? "code" : "sign-in"}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.scroll, {
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 20,
          paddingLeft: insets.left + 20,
          paddingRight: insets.right + 20,
        }]}
      >
        <Animated.View style={[styles.column, wide && styles.dialog, {
          opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }],
        }]}>
          {onClose && wide ? closeButton : null}
          {waiting ? <SecondStepView email={waiting.user.email ?? ""} /> : <>
          <Text accessibilityRole="header" style={styles.title}>{company ? "Company sign-in" : "Welcome back"}</Text>
          <Text style={styles.lead}>{company ? "Sign in with your company credentials" : `Sign in to your ${SUITE_ACCOUNT_NAME}`}</Text>
          {errorText ? (
            <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorBox}>
              <Text style={styles.error}>{errorText}</Text>
            </View>
          ) : null}
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>{company ? "Work email or company domain" : "Email"}</Text>
              <TextInput
                key={company ? "company" : "email"}
                accessibilityLabel={company ? "Work email or company domain" : "Email"}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={company ? "email" : "username"}
                editable={!busy}
                inputMode="email"
                placeholder={company ? "you@company.com" : "you@example.com"}
                placeholderTextColor={colors.inkQuiet}
                selectionColor={colors.accentTint}
                cursorColor={colors.ink}
                keyboardAppearance={theme}
                value={company ? work : email}
                onChangeText={company ? setWork : setEmail}
                returnKeyType={company ? "go" : "next"}
                onSubmitEditing={() => company ? void submit() : passwordField.current?.focus()}
                onFocus={() => setFocused("email")} onBlur={() => setFocused(null)}
                style={[styles.input, focused === "email" && styles.focused, busy && styles.inputBusy]}
              />
            </View>
            {!company && <View style={styles.field}>
              <View style={styles.row}>
                <Text style={styles.label}>Password</Text>
                <Pressable accessibilityRole="link" disabled={busy} onPress={() => void openAccount("forgot")}
                  style={({ pressed }) => [styles.forgot, pressed && styles.pressed]}>
                  <Text style={styles.forgotText}>Forgot password?</Text>
                </Pressable>
              </View>
              <TextInput ref={passwordField} accessibilityLabel="Password"
                keyboardAppearance={theme} selectionColor={colors.accentTint} cursorColor={colors.ink} editable={!busy} autoCapitalize="none" autoCorrect={false}
                autoComplete="current-password" secureTextEntry value={password} onChangeText={setPassword}
                onSubmitEditing={() => void submit()} returnKeyType="go"
                onFocus={() => setFocused("password")} onBlur={() => setFocused(null)}
                style={[styles.input, focused === "password" && styles.focused, busy && styles.inputBusy]} />
            </View>}
            <Pressable accessibilityRole="button" accessibilityLabel={company ? "Continue with SSO" : "Sign in"}
              accessibilityState={{ disabled: !canSubmit, busy: pending === "password" || pending === "company" }}
              disabled={!canSubmit}
              onPress={() => void submit()}
              style={({ pressed }) => [styles.submit, pressed && styles.submitPressed, !filled && !busy && styles.submitOff]}>
              {pending === "password" || pending === "company" ? <ActivityIndicator size="small" color={colors.onAccent} style={styles.ring} /> : null}
              <Text style={[styles.submitText, !filled && !busy && styles.submitOffText]}>
                {pending === "password" ? "Signing in…" : pending === "company" ? "Continuing…" : company ? "Continue with SSO" : "Sign in"}
              </Text>
            </Pressable>
          </View>
          {!company && <View style={styles.divider}>
            <View style={styles.line} /><Text style={styles.muted}>or</Text><View style={styles.line} />
          </View>}
          {!company && <>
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
              {passkeys ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={pending !== null}
                  onPress={() => void signInWithPasskey()}
                  style={({ pressed }) => [styles.provider, pressed && styles.pressed, pending && pending !== "passkey" && styles.dim]}
                >
                  <SurveyIcon name="passkey" size={18} color={colors.ink} />
                  <Text style={styles.providerText}>Sign in with a passkey</Text>
                  {pending === "passkey" ? <ActivityIndicator color={colors.inkMuted} style={styles.spinner} /> : null}
                </Pressable>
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
          </>}
          {pending === "finishing" || pending === "apple" ? <Text accessibilityLiveRegion="polite" style={styles.muted}>Finishing sign-in…</Text> : null}
          <StoreLegalLinks />
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => showCompany(!company)}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Text style={styles.linkText}>{company ? "Back to sign in" : "Sign in with company SSO"}</Text>
          </Pressable>
          {!company && <View style={styles.footer}>
              <Text style={styles.muted}>Don’t have an account?</Text>
              <Pressable accessibilityRole="link" disabled={busy} onPress={() => void openAccount("create")}
                style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
                <Text style={styles.linkText}>Create an account</Text>
              </Pressable>
          </View>}
          </>}
        </Animated.View>
      </ScrollView>
      {onClose && !wide ? closeButton : null}
      {humanCheck}
    </KeyboardAvoidingView>
  );
}

/** Survey's SecondStepForm: the code, or the one recovery code for a lost phone. */
function SecondStepView({ email }: { email: string }) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const [lost, setLost] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [focused, setFocused] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  useLayoutGlide(errorText ? "error" : "", useReduceMotion());

  async function send(value: string) {
    if (busy) return;
    if (!lost && value.length !== 6) return setErrorText("Enter the 6 numbers from your authenticator app.");
    if (lost && !value.trim()) return setErrorText("Enter your recovery code.");
    setErrorText("");
    setBusy(true);
    try {
      // The app opens by itself once the sign-in is whole.
      await (lost ? enterRecoveryCode : proveSecondStep)(supabase, value);
    } catch (error) {
      haptics.error();
      setErrorText(secondStepErrorMessage(error));
      setCode("");
      setBusy(false);
      setTimeout(() => field.current?.focus(), 0);
    }
  }

  // The field stays on while a code is checked: turned off it drops the keyboard,
  // and an iPhone then asks to keep the password over this screen.
  function change(text: string) {
    if (busy) return;
    if (lost) return setCode(text);
    const digits = text.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6) void send(digits);
  }

  async function leave() {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: "local" }).catch((caught: unknown) => ({ error: caught }));
    if (error) setErrorText(secondStepErrorMessage(error));
    setBusy(false);
  }

  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>Enter your code</Text>
      <Text style={styles.lead}>Two-step sign-in is on for {email}</Text>
      {errorText ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorBox}>
          <Text style={styles.error}>{errorText}</Text>
        </View>
      ) : null}
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>{lost ? "Recovery code" : "Code from your authenticator app"}</Text>
          <TextInput
            key={lost ? "recovery" : "code"}
            testID="second-step-code"
            ref={field}
            accessibilityLabel={lost ? "Recovery code" : "Code from your authenticator app"}
            autoFocus
            autoCapitalize={lost ? "characters" : "none"}
            autoCorrect={false}
            autoComplete={lost ? "off" : "one-time-code"}
            inputMode={lost ? "text" : "numeric"}
            placeholder={lost ? "XXXXX-XXXXX-XXXXX-XXXXX" : "123456"}
            placeholderTextColor={colors.inkQuiet}
            selectionColor={colors.accentTint}
            cursorColor={colors.ink}
            keyboardAppearance={theme}
            value={code}
            onChangeText={change}
            returnKeyType="go"
            onSubmitEditing={() => void send(code)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={[styles.input, focused && styles.focused, busy && styles.inputBusy]}
          />
        </View>
        {lost ? <Text style={styles.note}>This turns two-step sign-in off. You can turn it on again with your new phone.</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Continue"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={() => void send(code)}
          style={({ pressed }) => [styles.submit, pressed && styles.submitPressed]}>
          {busy ? <ActivityIndicator size="small" color={colors.onAccent} style={styles.ring} /> : null}
          <Text style={styles.submitText}>{busy ? "Checking…" : "Continue"}</Text>
        </Pressable>
      </View>
      <View style={[styles.row, styles.secondStepFoot]}>
        <Pressable accessibilityRole="button" disabled={busy}
          onPress={() => { setLost(!lost); setCode(""); setErrorText(""); }}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.linkText}>{lost ? "Use my authenticator app" : "Lost your phone?"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void leave()}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.linkText}>Use another account</Text>
        </Pressable>
      </View>
    </>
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

// Survey AuthModal.css: full-width below 768px, centered dialog on tablets.
const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  backdrop: { backgroundColor: colors.paperDeep },
  scroll: { flexGrow: 1 },
  column: { width: "100%" as const, alignSelf: "center" },
  dialog: { maxWidth: 440, padding: 28, marginVertical: "auto", borderRadius: 10, borderWidth: 1, borderColor: colors.rule, backgroundColor: colors.paper },
  close: { position: "absolute" as const, zIndex: 1, width: 24, height: 24, borderRadius: 6, alignItems: "center" as const, justifyContent: "center" as const },
  title: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 20.4, color: colors.ink, marginBottom: 6 },
  lead: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18.75, color: colors.inkMuted, marginBottom: 16 },
  form: { gap: 14 },
  field: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" },
  input: {
    minHeight: 44, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1,
    borderColor: colors.edge, borderRadius: radius, backgroundColor: colors.paperDeep,
    color: colors.ink, fontFamily: fonts.regular, fontSize: 16,
  },
  focused: { borderColor: colors.inkMuted },
  // Survey: a field is quiet while the form works.
  inputBusy: { backgroundColor: colors.paper, color: colors.inkQuiet },
  forgot: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4, marginTop: -14, marginBottom: -6, marginRight: -4 },
  forgotText: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft },
  submit: {
    marginTop: 6, minHeight: 44, paddingVertical: 10, borderRadius: radius, backgroundColor: colors.accent,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  submitText: { fontFamily: fonts.bold, fontSize: 13, color: colors.onAccent },
  submitPressed: { backgroundColor: colors.accentPressed },
  // Survey AuthModal.css: a submit with nothing to send is raised-2 grey with text-3 words, not a dimmed accent.
  submitOff: { backgroundColor: colors.paperRaised2 },
  submitOffText: { color: colors.inkMuted },
  ring: { transform: [{ scale: 0.7 }], marginHorizontal: -4 },
  divider: { flexDirection: "row", gap: 14, marginVertical: 12, alignItems: "center" },
  line: { flex: 1, height: 1, backgroundColor: colors.paperRaised2 },
  footer: {
    flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 4,
    borderTopWidth: 1, borderColor: colors.rule, paddingTop: 4, marginTop: 12,
  },
  link: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  linkText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.inkSoft, textDecorationLine: "underline" },
  note: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.inkMuted },
  secondStepFoot: { columnGap: 16, borderTopWidth: 1, borderColor: colors.rule, paddingTop: 4, marginTop: 12 },
  muted: { textAlign: "center", fontFamily: fonts.regular, fontSize: 12.5, color: colors.inkMuted },
  // Survey's error box: a soft red fill inside a 45% red line, text-1 words at 12.5.
  errorBox: {
    marginBottom: 16, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: colors.dangerEdge, backgroundColor: colors.dangerSoft,
  },
  error: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.ink },
  buttons: { gap: 10, marginVertical: 12 },
  appleButton: { width: "100%" as const, height: 44 },
  provider: {
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 10,
    paddingHorizontal: 12, borderWidth: 1, borderColor: colors.rule, borderRadius: radius, backgroundColor: colors.paperRaised2,
  },
  providerText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  spinner: { marginLeft: 4 },
  pressed: { backgroundColor: colors.pressed },
  dim: { opacity: 0.45 },
}));
