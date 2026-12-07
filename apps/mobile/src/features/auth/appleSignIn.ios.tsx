import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { supabase } from "@/lib/supabase";
import { radius } from "@/theme";

export async function appleSignInAvailable() {
  if (process.env.EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED !== "true") return false;
  return AppleAuthentication.isAvailableAsync();
}

export function AppleSignInButton({ dark, onPress }: { dark: boolean; onPress: () => void }) {
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={dark
        ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
        : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={radius}
      style={{ width: "100%", height: 50 }}
      onPress={onPress}
    />
  );
}

export async function requestAppleSignIn() {
  const nonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const { identityToken } = await AppleAuthentication.signInAsync({
      nonce: hashedNonce,
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!identityToken) throw new Error("Missing Apple identity token.");
    const { error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: identityToken,
      nonce,
    });
    if (error) throw error;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ERR_REQUEST_CANCELED") return;
    throw error;
  }
}
